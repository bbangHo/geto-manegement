import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { grantPokemonBonus } from "@/lib/pokemon-server";
import { getAdminClient, hasServiceRoleKey, isSupabaseConfigured } from "@/lib/supabase";
import type { Guideline, MenuItem, Revision } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Payload = Record<string, unknown>;

function unauthorized() {
  return NextResponse.json({ ok: false, error: "로그인이 필요해요. 닉네임과 개인 비밀번호로 로그인해 주세요." }, { status: 401 });
}

function menuRow(menu: MenuItem) {
  const now = new Date().toISOString();
  const m: MenuItem = { ...menu, updatedAt: now };
  return {
    row: {
      id: m.id,
      product_id: m.productId,
      name: m.name,
      category: m.category,
      price: m.price,
      status: m.status,
      archived: m.archived,
      thumb: m.thumb,
      data: m,
      updated_at: now,
    },
    menu: m,
  };
}

function guidelineRow(g: Guideline) {
  const now = new Date().toISOString();
  const item: Guideline = { ...g, updatedAt: now };
  return {
    row: {
      id: item.id,
      title: item.title,
      emoji: item.emoji,
      sort_order: item.sortOrder,
      data: item,
      updated_at: now,
    },
    guideline: item,
  };
}

function revisionRow(rev: Omit<Revision, "id" | "createdAt"> & { id?: string; createdAt?: string }) {
  const item: Revision = {
    id: rev.id ?? randomUUID(),
    entityType: rev.entityType,
    entityId: rev.entityId,
    entityTitle: rev.entityTitle,
    action: rev.action,
    authorName: rev.authorName,
    photoCount: rev.photoCount ?? 0,
    summary: rev.summary ?? null,
    snapshot: rev.snapshot,
    createdAt: rev.createdAt ?? new Date().toISOString(),
  };
  return {
    item,
    row: {
      id: item.id,
      entity_type: item.entityType,
      entity_id: item.entityId,
      entity_title: item.entityTitle,
      action: item.action,
      author_name: item.authorName,
      photo_count: item.photoCount,
      summary: item.summary,
      snapshot: item.snapshot,
      created_at: item.createdAt,
    },
  };
}

async function insertRevision(sb: ReturnType<typeof getAdminClient>, rev: Omit<Revision, "id" | "createdAt">) {
  const { item, row } = revisionRow(rev);
  const { error } = await sb.from("revisions").insert(row);
  if (error) throw error;
  return item;
}

export async function POST(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session || !session.name) return unauthorized();
  const authorName = session.name; // 서버 세션에 서명된 닉네임만 신뢰한다
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "local-mode" }, { status: 409 });
  }
  if (!hasServiceRoleKey()) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY가 설정되지 않아 서버 저장을 할 수 없습니다." },
      { status: 500 },
    );
  }

  let body: { action?: string; payload?: Payload };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  const action = body.action;
  const payload = body.payload ?? {};
  const claimedName = typeof payload.authorName === "string" ? payload.authorName.trim() : "";
  if (claimedName && claimedName !== authorName) {
    return NextResponse.json({ ok: false, error: "로그인한 닉네임과 일치하지 않습니다." }, { status: 403 });
  }
  const sb = getAdminClient();

  try {
    switch (action) {
      case "menu.save": {
        const menu = payload.menu as MenuItem;
        const authorName = session.name;
        const summary = payload.summary ? String(payload.summary) : null;
        const photoCount = Math.max(0, Number(payload.photoCount ?? 0));
        if (!menu?.id || !menu?.name) return NextResponse.json({ ok: false, error: "메뉴 데이터가 올바르지 않습니다." }, { status: 400 });
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const { row, menu: saved } = menuRow({ ...menu, authorName });
        const { error } = await sb.from("menus").upsert(row, { onConflict: "id" });
        if (error) throw error;
        const revision = await insertRevision(sb, {
          entityType: "menu",
          entityId: saved.id,
          entityTitle: saved.name,
          action: photoCount > 0 ? "레시피 수정 (+사진)" : "레시피 수정",
          authorName,
          photoCount,
          summary,
          snapshot: saved,
        });
        const bonus = await grantPokemonBonus(authorName, "recipe");
        return NextResponse.json({ ok: true, menu: saved, revision, bonus });
      }

      case "guideline.save": {
        const guideline = payload.guideline as Guideline;
        const authorName = session.name;
        const summary = payload.summary ? String(payload.summary) : null;
        const isNew = Boolean(payload.isNew);
        if (!guideline?.id || !guideline?.title) return NextResponse.json({ ok: false, error: "가이드라인 데이터가 올바르지 않습니다." }, { status: 400 });
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const { row, guideline: saved } = guidelineRow({ ...guideline, authorName });
        const { error } = await sb.from("guidelines").upsert(row, { onConflict: "id" });
        if (error) throw error;
        const revision = await insertRevision(sb, {
          entityType: "guideline",
          entityId: saved.id,
          entityTitle: saved.title,
          action: isNew ? "가이드라인 추가" : "가이드라인 수정",
          authorName,
          photoCount: 0,
          summary,
          snapshot: saved,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, guideline: saved, revision, bonus });
      }

      case "guideline.delete": {
        const id = String(payload.id ?? "");
        const title = String(payload.title ?? "");
        const authorName = session.name;
        // 삭제 직전 전체 객체를 스냅샷으로 보관 → 역사에서 원클릭 복구 가능 (append-only)
        const { data: existingRow } = await sb.from("guidelines").select("data").eq("id", id).maybeSingle();
        const existingData = (existingRow as { data?: Guideline } | null)?.data;
        const snapshot = (payload.guideline as Guideline | undefined) ?? existingData ?? { id, title };
        const { error } = await sb.from("guidelines").delete().eq("id", id);
        if (error) throw error;
        const revision = await insertRevision(sb, {
          entityType: "guideline",
          entityId: id,
          entityTitle: title || snapshot.title || id,
          action: "가이드라인 삭제",
          authorName,
          photoCount: 0,
          summary: String(payload.summary ?? "") || null,
          snapshot,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, revision, bonus });
      }

      case "guideline.reorder": {
        const guidelines = (payload.guidelines as Guideline[]) ?? [];
        const authorName = session.name;
        const rows = guidelines.map((g, i) => guidelineRow({ ...g, sortOrder: i + 1 }).row);
        const { error } = await sb.from("guidelines").upsert(rows, { onConflict: "id" });
        if (error) throw error;
        const revision = await insertRevision(sb, {
          entityType: "guideline",
          entityId: "order",
          entityTitle: "가이드라인 순서",
          action: "순서 변경",
          authorName,
          photoCount: 0,
          summary: guidelines.map((g) => g.title).join(" → "),
          snapshot: guidelines,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, revisions: rows.map((r) => r.data as Guideline), revision, bonus });
      }

      case "revision.restore": {
        // append-only 버전 복구: 이전 스냅샷은 절대 지우지 않고, 복구 행위 자체도 새 revision 으로 남긴다.
        const revisionId = String(payload.revisionId ?? "");
        const authorName = session.name;
        const { data: revRow, error: revErr } = await sb.from("revisions").select("*").eq("id", revisionId).single();
        if (revErr || !revRow) return NextResponse.json({ ok: false, error: "해당 역사를 찾을 수 없습니다." }, { status: 404 });
        const rev = revRow as {
          entity_type?: string;
          entity_id?: string;
          action?: string;
          author_name?: string;
          created_at?: string;
          snapshot?: unknown;
        };
        const auditSummary = `${String(rev.author_name ?? "")}님의 ${String(rev.created_at ?? "")} 버전으로 복구`;

        if (rev.entity_type === "menu") {
          const snapshot = rev.snapshot as MenuItem;
          if (!snapshot?.id) return NextResponse.json({ ok: false, error: "복원할 스냅샷이 없습니다." }, { status: 400 });
          const { row, menu: saved } = menuRow({ ...snapshot, archived: Boolean(snapshot.archived), authorName });
          const { error } = await sb.from("menus").upsert(row, { onConflict: "id" });
          if (error) throw error;
          const revision = await insertRevision(sb, {
            entityType: "menu",
            entityId: saved.id,
            entityTitle: saved.name,
            action: "버전 복구",
            authorName,
            photoCount: 0,
            summary: auditSummary,
            snapshot: saved,
          });
          const bonus = await grantPokemonBonus(authorName, "recipe");
          return NextResponse.json({ ok: true, entityType: "menu", mode: "single", entity: saved, revision, bonus });
        }

        if (rev.entity_type === "guideline" && rev.entity_id === "order") {
          const list = rev.snapshot as Guideline[];
          if (!Array.isArray(list) || list.length === 0) {
            return NextResponse.json({ ok: false, error: "복원할 스냅샷이 없습니다." }, { status: 400 });
          }
          const restored = list.map((g, i) => ({ ...g, sortOrder: i + 1 }));
          const rows = restored.map((g) => guidelineRow(g).row);
          const { error } = await sb.from("guidelines").upsert(rows, { onConflict: "id" });
          if (error) throw error;
          const revision = await insertRevision(sb, {
            entityType: "guideline",
            entityId: "order",
            entityTitle: "가이드라인 순서",
            action: "버전 복구",
            authorName,
            photoCount: 0,
            summary: auditSummary,
            snapshot: restored,
          });
          const bonus = await grantPokemonBonus(authorName, "other");
          return NextResponse.json({ ok: true, entityType: "guideline", mode: "order", guidelines: restored, revision, bonus });
        }

        if (rev.entity_type === "guideline") {
          const snapshot = rev.snapshot as Guideline;
          if (!snapshot?.id) return NextResponse.json({ ok: false, error: "복원할 스냅샷이 없습니다." }, { status: 400 });
          // 삭제됐던 가이드라인이면 upsert 로 다시 복구된다.
          const { row, guideline: saved } = guidelineRow({ ...snapshot, authorName });
          const { error } = await sb.from("guidelines").upsert(row, { onConflict: "id" });
          if (error) throw error;
          const revision = await insertRevision(sb, {
            entityType: "guideline",
            entityId: saved.id,
            entityTitle: saved.title,
            action: "버전 복구",
            authorName,
            photoCount: 0,
            summary: auditSummary,
            snapshot: saved,
          });
          const bonus = await grantPokemonBonus(authorName, "other");
          return NextResponse.json({ ok: true, entityType: "guideline", mode: "single", entity: saved, revision, bonus });
        }

        return NextResponse.json({ ok: false, error: "이 역사는 되돌릴 수 없습니다." }, { status: 400 });
      }

      default:
        return NextResponse.json({ ok: false, error: `알 수 없는 action: ${action}` }, { status: 400 });
    }
  } catch (err) {
    console.error("[api/wiki] error", action, err);
    const message = err instanceof Error ? err.message : "저장에 실패했습니다.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
