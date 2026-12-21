import type { ContributorStats, Revision } from "./types";
import { SYSTEM_AUTHORS } from "./types";

export const AVATAR_COLORS = [
  "bg-orange-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-rose-500",
  "bg-amber-500",
  "bg-teal-500",
  "bg-indigo-500",
  "bg-pink-500",
  "bg-lime-600",
];

export function isSystemAuthor(name: string | null | undefined): boolean {
  if (!name) return true;
  return SYSTEM_AUTHORS.includes(name.trim());
}

export function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function initials(name: string): string {
  const n = name.trim();
  if (!n) return "?";
  // 한글/영문 모두 첫 1~2글자
  return n.slice(0, 2).toUpperCase();
}

export function badgeFor(c: Omit<ContributorStats, "badges">, topName?: string): string[] {
  const badges: string[] = [];
  if (topName && c.name === topName && c.edits > 0) badges.push("🥇 최다 편집");
  if (c.menuEdits >= 5) badges.push("👑 레시피 마스터");
  if (c.photoCount >= 3) badges.push("📸 사진 장인");
  if (c.guidelineEdits >= 2) badges.push("📜 가이드 수호자");
  if (c.storageEdits >= 3) badges.push("📍 재료 지도 지기");
  if (c.edits >= 1) badges.push("🌱 새싹 기여자");
  return badges;
}

export function computeContributors(revisions: Revision[]): ContributorStats[] {
  const map = new Map<
    string,
    {
      name: string;
      edits: number;
      photoCount: number;
      menuEdits: number;
      guidelineEdits: number;
      storageEdits: number;
      entities: Set<string>;
      firstAt: string;
      lastAt: string;
    }
  >();

  for (const r of revisions) {
    const name = (r.authorName || "").trim();
    if (isSystemAuthor(name)) continue;
    const cur =
      map.get(name) ??
      {
        name,
        edits: 0,
        photoCount: 0,
        menuEdits: 0,
        guidelineEdits: 0,
        storageEdits: 0,
        entities: new Set<string>(),
        firstAt: r.createdAt,
        lastAt: r.createdAt,
      };
    cur.edits += 1;
    cur.photoCount += Math.max(0, r.photoCount || 0);
    if (r.entityType === "menu") {
      cur.menuEdits += 1;
      if (!r.entityId.startsWith("order")) cur.entities.add(`menu:${r.entityId}`);
    } else if (r.entityType === "guideline") {
      cur.guidelineEdits += 1;
      if (r.entityId !== "order") cur.entities.add(`guideline:${r.entityId}`);
    } else if (r.entityType === "storage") {
      cur.storageEdits += 1;
      cur.entities.add(`storage:${r.entityId}`);
    }
    if (r.createdAt < cur.firstAt) cur.firstAt = r.createdAt;
    if (r.createdAt > cur.lastAt) cur.lastAt = r.createdAt;
    map.set(name, cur);
  }

  const list = Array.from(map.values()).map((c) => ({
    name: c.name,
    edits: c.edits,
    photoCount: c.photoCount,
    menuEdits: c.menuEdits,
    guidelineEdits: c.guidelineEdits,
    storageEdits: c.storageEdits,
    entities: Array.from(c.entities),
    firstAt: c.firstAt,
    lastAt: c.lastAt,
    badges: [] as string[],
  }));

  list.sort((a, b) => b.edits - a.edits || b.photoCount - a.photoCount || a.name.localeCompare(b.name));
  const top = list[0]?.edits >= 2 ? list[0]?.name : undefined;
  for (const c of list) c.badges = badgeFor(c, top);
  return list;
}

/** 특정 문서(레시피/가이드라인)에 기여한 사람 목록 (최근 기여 순, 중복 제거) */
export function contributorsFor(entityType: "menu" | "guideline" | "storage", entityId: string, revisions: Revision[]): string[] {
  const seen: string[] = [];
  const sorted = [...revisions].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  for (const r of sorted) {
    if (r.entityType !== entityType || r.entityId !== entityId) continue;
    const name = (r.authorName || "").trim();
    if (!name || isSystemAuthor(name)) continue;
    if (!seen.includes(name)) seen.push(name);
  }
  return seen;
}

export const BADGE_LEGEND: { icon: string; name: string; desc: string }[] = [
  { icon: "🥇", name: "최다 편집", desc: "가장 많이 편집한 1위 기여자 (2회 이상)" },
  { icon: "👑", name: "레시피 마스터", desc: "레시피를 5회 이상 편집" },
  { icon: "📸", name: "사진 장인", desc: "사진을 3장 이상 추가" },
  { icon: "📜", name: "가이드 수호자", desc: "가이드라인을 2회 이상 편집" },
  { icon: "📍", name: "재료 지도 지기", desc: "재료 지도 저장 위치 핀을 3회 이상 수정" },
  { icon: "🌱", name: "새싹 기여자", desc: "첫 편집을 남긴 모든 기여자" },
];
