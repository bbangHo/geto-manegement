import seedJson from "@/data/seed.json";
import { getAnonClient, isSupabaseConfigured } from "./supabase";
import type { Guideline, MenuItem, Revision, WikiData } from "./types";

type SeedShape = Omit<WikiData, "revisions" | "mode">;

function localData(): WikiData {
  const seed = seedJson as unknown as SeedShape;
  return {
    version: seed.version,
    generatedAt: seed.generatedAt,
    store: seed.store,
    stats: seed.stats,
    menus: seed.menus,
    archive: seed.archive,
    guidelines: [...seed.guidelines].sort((a, b) => a.sortOrder - b.sortOrder),
    revisions: [],
    mode: "local",
  };
}

/**
 * 초기 데이터 로드.
 * - Supabase 환경변수가 있고 테이블에 데이터가 있으면 Supabase 사용 (mode: "supabase")
 * - 아니면 시드 JSON + 브라우저 localStorage 폴백 (mode: "local")
 */
export async function getInitialWikiData(): Promise<WikiData> {
  const fallback = localData();
  if (!isSupabaseConfigured()) return fallback;

  try {
    const sb = getAnonClient();
    const [menusRes, guidesRes, revRes] = await Promise.all([
      sb.from("menus").select("id,data,updated_at,archived").order("name"),
      sb.from("guidelines").select("id,data,sort_order,updated_at").order("sort_order", { ascending: true }),
      sb.from("revisions").select("*").order("created_at", { ascending: false }).limit(1000),
    ]);
    if (menusRes.error) throw menusRes.error;
    if (guidesRes.error) throw guidesRes.error;
    if (revRes.error) throw revRes.error;

    const rows = (menusRes.data ?? []) as { id: string; data: MenuItem; updated_at?: string; archived?: boolean }[];
    if (rows.length === 0) {
      // 스키마는 있으나 아직 시드가 안 들어간 경우 → 시드 + 로컬 모드로 즉시 사용 가능
      console.warn("[geto-management] Supabase menus table is empty. Run `npm run seed:supabase` to seed.");
      return fallback;
    }

    const allMenus: MenuItem[] = rows.map((r) => ({ ...(r.data as MenuItem), updatedAt: r.updated_at || r.data.updatedAt }));
    const menus = allMenus.filter((m) => !m.archived);
    const archive = allMenus.filter((m) => m.archived);

    const guidelines: Guideline[] = ((guidesRes.data ?? []) as { id: string; data: Guideline; sort_order?: number; updated_at?: string }[])
      .map((r) => ({ ...(r.data as Guideline), sortOrder: r.sort_order ?? r.data.sortOrder, updatedAt: r.updated_at || r.data.updatedAt }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const revisions: Revision[] = ((revRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      entityType: (r.entity_type as "menu" | "guideline" | "storage") ?? "menu",
      entityId: String(r.entity_id ?? ""),
      entityTitle: String(r.entity_title ?? ""),
      action: String(r.action ?? ""),
      authorName: String(r.author_name ?? ""),
      photoCount: Number(r.photo_count ?? 0),
      summary: (r.summary as string | null) ?? null,
      snapshot: r.snapshot,
      createdAt: String(r.created_at ?? new Date().toISOString()),
    }));

    return {
      ...fallback,
      menus,
      archive,
      guidelines: guidelines.length ? guidelines : fallback.guidelines,
      revisions,
      mode: "supabase",
    };
  } catch (err) {
    console.error("[geto-management] Supabase load failed, falling back to local mode:", err);
    return fallback;
  }
}
