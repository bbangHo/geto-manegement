import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import storageSeed from "@/data/storage-seed.json";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { grantPokemonBonus } from "@/lib/pokemon-server";
import {
  clampPercent,
  STORAGE_COLORS,
  type StoragePin,
  type StorageZone,
} from "@/lib/storage";
import { getAdminClient, getAnonClient, hasServiceRoleKey, isSupabaseConfigured } from "@/lib/supabase";
import type { Revision } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SeedShape = { zones: StorageZone[]; pins: StoragePin[] };
const seed = storageSeed as unknown as SeedShape;

function seedData(): { zones: StorageZone[]; pins: StoragePin[] } {
  const now = new Date().toISOString();
  return {
    zones: seed.zones.map((z) => ({
      ...z,
      description: z.description ?? null,
      createdAt: z.updatedAt ?? now,
      updatedAt: z.updatedAt ?? now,
    })),
    pins: seed.pins.map((p) => ({
      ...p,
      memo: p.memo ?? null,
      updatedAt: p.updatedAt ?? now,
      updatedBy: p.updatedBy || "매장 기본 매뉴얼",
      createdAt: p.createdAt ?? p.updatedAt ?? now,
      createdBy: p.createdBy ?? p.updatedBy ?? "매장 기본 매뉴얼",
    })),
  };
}

type ZoneRow = {
  id: string;
  name: string;
  description?: string | null;
  image_url: string;
  sort_order?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type PinRow = {
  id: string;
  zone_id: string;
  label: string;
  memo?: string | null;
  x: number | string;
  y: number | string;
  color?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
  created_at?: string | null;
  created_by?: string | null;
};

function mapZone(r: ZoneRow): StorageZone {
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    description: r.description ?? null,
    imageUrl: String(r.image_url ?? ""),
    sortOrder: Number(r.sort_order ?? 0),
    createdAt: r.created_at ?? undefined,
    updatedAt: r.updated_at ?? undefined,
  };
}

function mapPin(r: PinRow): StoragePin {
  return {
    id: String(r.id),
    zoneId: String(r.zone_id),
    label: String(r.label ?? ""),
    memo: r.memo ?? null,
    x: Number(r.x),
    y: Number(r.y),
    color: r.color || STORAGE_COLORS[0].key,
    updatedAt: String(r.updated_at ?? new Date().toISOString()),
    updatedBy: String(r.updated_by ?? "시스템"),
    createdAt: r.created_at ?? undefined,
    createdBy: r.created_by ?? undefined,
  };
}

function unauthorized() {
  return NextResponse.json(
    { ok: false, error: "로그인이 필요해요. 닉네임과 개인 비밀번호로 로그인해 주세요." },
    { status: 401 },
  );
}

function cleanAuthor(v: unknown): string {
  return String(v ?? "").trim().slice(0, 20);
}
function cleanLabel(v: unknown): string {
  return String(v ?? "").trim().slice(0, 40);
}
function cleanMemo(v: unknown): string | null {
  const s = String(v ?? "").trim().slice(0, 200);
  return s || null;
}
function cleanColor(v: unknown): string {
  const s = String(v ?? "");
  return STORAGE_COLORS.some((c) => c.key === s) ? s : STORAGE_COLORS[0].key;
}
function cleanImageUrl(v: unknown): string {
  const s = String(v ?? "").trim().slice(0, 1000);
  if (!s) return "";
  if (s.startsWith("/") || /^https?:\/\//i.test(s)) return s;
  return "";
}

function revisionItem(input: {
  entityId: string;
  entityTitle: string;
  action: string;
  authorName: string;
  summary: string | null;
  snapshot: unknown;
}): { item: Revision; row: Record<string, unknown> } {
  const item: Revision = {
    id: randomUUID(),
    entityType: "storage",
    entityId: input.entityId,
    entityTitle: input.entityTitle,
    action: input.action,
    authorName: input.authorName,
    photoCount: 0,
    summary: input.summary,
    snapshot: input.snapshot,
    createdAt: new Date().toISOString(),
  };
  const row = {
    id: item.id,
    entity_type: item.entityType,
    entity_id: item.entityId,
    entity_title: item.entityTitle,
    action: item.action,
    author_name: item.authorName,
    photo_count: 0,
    summary: item.summary,
    snapshot: item.snapshot,
    created_at: item.createdAt,
  };
  return { item, row };
}

export async function GET() {
  const fallback = () => {
    const data = seedData();
    return NextResponse.json({ ok: true, mode: "local", zones: data.zones, pins: data.pins });
  };
  if (!isSupabaseConfigured()) return fallback();

  try {
    const sb = getAnonClient();
    const [zonesRes, pinsRes] = await Promise.all([
      sb.from("storage_zones").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      sb.from("storage_pins").select("*").order("created_at", { ascending: true }),
    ]);
    if (zonesRes.error) throw zonesRes.error;
    if (pinsRes.error) throw pinsRes.error;

    const zones = ((zonesRes.data ?? []) as ZoneRow[]).map(mapZone);
    if (zones.length === 0) return fallback();
    const zoneIds = new Set(zones.map((z) => z.id));
    const pins = ((pinsRes.data ?? []) as PinRow[])
      .map(mapPin)
      .filter((p) => zoneIds.has(p.zoneId) && Number.isFinite(p.x) && Number.isFinite(p.y));

    return NextResponse.json({ ok: true, mode: "supabase", zones, pins });
  } catch (err) {
    console.error("[api/storage] GET fallback:", err instanceof Error ? err.message : err);
    return fallback();
  }
}

export async function POST(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session || !session.name) return unauthorized();
  const sessionAuthor = session.name; // 서버 세션에 서명된 닉네임만 신뢰
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "local-mode" }, { status: 409 });
  }
  if (!hasServiceRoleKey()) {
    return NextResponse.json(
      { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY가 설정되지 않아 서버 저장을 할 수 없습니다." },
      { status: 500 },
    );
  }

  let body: { action?: string; payload?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  const action = body.action;
  const payload = body.payload ?? {};
  const claimedAuthor = cleanAuthor(payload.authorName);
  if (claimedAuthor && claimedAuthor !== sessionAuthor) {
    return NextResponse.json({ ok: false, error: "로그인한 닉네임과 일치하지 않습니다." }, { status: 403 });
  }
  const sb = getAdminClient();

  async function loadZone(zoneId: string): Promise<StorageZone | null> {
    const { data, error } = await sb.from("storage_zones").select("*").eq("id", zoneId).maybeSingle();
    if (error) throw error;
    return data ? mapZone(data as ZoneRow) : null;
  }

  async function loadPin(id: string): Promise<StoragePin | null> {
    const { data, error } = await sb.from("storage_pins").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? mapPin(data as PinRow) : null;
  }

  async function insertRevision(input: Parameters<typeof revisionItem>[0]) {
    const { item, row } = revisionItem(input);
    const { error } = await sb.from("revisions").insert(row);
    if (error) throw error;
    return item;
  }

  try {
    switch (action) {
      case "pin.create": {
        const authorName = sessionAuthor;
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const zoneId = String(payload.zoneId ?? "");
        const zone = await loadZone(zoneId);
        if (!zone) return NextResponse.json({ ok: false, error: "해당 구역을 찾을 수 없습니다." }, { status: 404 });
        const label = cleanLabel(payload.label);
        if (!label) return NextResponse.json({ ok: false, error: "재료 이름을 입력해 주세요." }, { status: 400 });
        const memo = cleanMemo(payload.memo);
        const x = clampPercent(Number(payload.x));
        const y = clampPercent(Number(payload.y));
        const color = cleanColor(payload.color);
        const now = new Date().toISOString();
        const row = {
          id: randomUUID(),
          zone_id: zoneId,
          label,
          memo,
          x,
          y,
          color,
          created_by: authorName,
          updated_by: authorName,
          created_at: now,
          updated_at: now,
        };
        const { error } = await sb.from("storage_pins").insert(row);
        if (error) throw error;
        const pin = mapPin(row as PinRow);
        const revision = await insertRevision({
          entityId: zoneId,
          entityTitle: zone.name,
          action: "저장 위치 추가",
          authorName,
          summary: `'${label}' 핀 추가 (${Math.round(x)}%, ${Math.round(y)}%)`,
          snapshot: pin,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, pin, revision, bonus });
      }

      case "pin.update": {
        const authorName = sessionAuthor;
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const id = String(payload.id ?? "");
        const existing = await loadPin(id);
        if (!existing) return NextResponse.json({ ok: false, error: "핀을 찾을 수 없습니다." }, { status: 404 });
        const zone = await loadZone(existing.zoneId);
        if (!zone) return NextResponse.json({ ok: false, error: "해당 구역을 찾을 수 없습니다." }, { status: 404 });

        const label = payload.label === undefined ? existing.label : cleanLabel(payload.label);
        if (!label) return NextResponse.json({ ok: false, error: "재료 이름을 입력해 주세요." }, { status: 400 });
        const memo = payload.memo === undefined ? existing.memo ?? null : cleanMemo(payload.memo);
        const x = payload.x === undefined ? existing.x : clampPercent(Number(payload.x));
        const y = payload.y === undefined ? existing.y : clampPercent(Number(payload.y));
        const color = payload.color === undefined ? existing.color : cleanColor(payload.color);
        const now = new Date().toISOString();

        const { error } = await sb
          .from("storage_pins")
          .update({ label, memo, x, y, color, updated_by: authorName, updated_at: now })
          .eq("id", id);
        if (error) throw error;

        const updated: StoragePin = {
          ...existing,
          label,
          memo,
          x,
          y,
          color,
          updatedBy: authorName,
          updatedAt: now,
        };

        const positionChanged = Math.abs(x - existing.x) > 0.05 || Math.abs(y - existing.y) > 0.05;
        const textChanged =
          label !== existing.label || (memo ?? "") !== (existing.memo ?? "") || color !== existing.color;
        const parts: string[] = [];
        if (positionChanged) {
          parts.push(`위치 (${Math.round(existing.x)}%, ${Math.round(existing.y)}%) → (${Math.round(x)}%, ${Math.round(y)}%)`);
        }
        if (label !== existing.label) parts.push(`이름 '${existing.label}' → '${label}'`);
        if ((memo ?? "") !== (existing.memo ?? "")) parts.push("메모 변경");
        if (color !== existing.color) parts.push("색상 변경");
        const revision = await insertRevision({
          entityId: zone.id,
          entityTitle: zone.name,
          action: positionChanged && !textChanged ? "위치 이동" : "저장 위치 수정",
          authorName,
          summary: `'${label}' 핀 ${parts.join(" · ") || "수정"}`,
          snapshot: updated,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, pin: updated, revision, bonus });
      }

      case "pin.delete": {
        const authorName = sessionAuthor;
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const id = String(payload.id ?? "");
        const existing = await loadPin(id);
        if (!existing) return NextResponse.json({ ok: false, error: "핀을 찾을 수 없습니다." }, { status: 404 });
        const zone = await loadZone(existing.zoneId);
        const { error } = await sb.from("storage_pins").delete().eq("id", id);
        if (error) throw error;
        const revision = await insertRevision({
          entityId: existing.zoneId,
          entityTitle: zone?.name ?? "재료 지도",
          action: "저장 위치 삭제",
          authorName,
          summary: `'${existing.label}' 핀 삭제`,
          snapshot: existing,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, id, revision, bonus });
      }

      case "zone.create": {
        const authorName = sessionAuthor;
        if (!authorName) return NextResponse.json({ ok: false, error: "닉네임이 필요합니다." }, { status: 400 });
        const name = cleanLabel(payload.name);
        if (!name) return NextResponse.json({ ok: false, error: "구역 이름을 입력해 주세요." }, { status: 400 });
        const imageUrl = cleanImageUrl(payload.imageUrl);
        if (!imageUrl) return NextResponse.json({ ok: false, error: "구역 사진이 필요합니다." }, { status: 400 });
        const description = cleanMemo(payload.description);

        const { data: lastRow, error: lastErr } = await sb
          .from("storage_zones")
          .select("sort_order")
          .order("sort_order", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (lastErr) throw lastErr;
        const sortOrder = Number((lastRow as { sort_order?: number } | null)?.sort_order ?? 0) + 1;
        const now = new Date().toISOString();
        const row: ZoneRow = {
          id: `zone-${randomUUID()}`,
          name,
          description,
          image_url: imageUrl,
          sort_order: sortOrder,
          created_at: now,
          updated_at: now,
        };
        const { error } = await sb.from("storage_zones").insert(row);
        if (error) throw error;
        const zone = mapZone(row);
        const revision = await insertRevision({
          entityId: zone.id,
          entityTitle: zone.name,
          action: "재료 지도 사진 추가",
          authorName,
          summary: `새 구역 '${name}' 사진 추가`,
          snapshot: zone,
        });
        const bonus = await grantPokemonBonus(authorName, "other");
        return NextResponse.json({ ok: true, zone, revision, bonus });
      }

      default:
        return NextResponse.json({ ok: false, error: `알 수 없는 action: ${action}` }, { status: 400 });
    }
  } catch (err) {
    console.error("[api/storage] error", action, err);
    const message = err instanceof Error ? err.message : "저장에 실패했습니다.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
