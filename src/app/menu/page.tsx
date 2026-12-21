"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { MenuCard } from "@/components/MenuCard";
import { useWiki } from "@/components/WikiProvider";
import { contributorsFor } from "@/lib/contributors";
import { categoryEmoji, normalize } from "@/lib/format";
import type { MenuItem } from "@/lib/types";

const CATEGORY_ORDER = ["음료수", "식사류", "라면", "간식", "신메뉴.이벤트", "핫도그", "세트메뉴", "토핑", "반찬"];

function matchesQuery(m: MenuItem, q: string): boolean {
  if (!q) return true;
  const haystack = [
    m.name,
    m.category,
    m.summary,
    m.statusLabel,
    ...(m.badges || []),
    ...(m.ingredients || []),
    ...(m.tips || []),
    ...(m.steps || []).map((s) => `${s.text} ${s.tip ?? ""}`),
    m.note ?? "",
  ]
    .join(" ")
    .toLowerCase();
  const normHay = normalize(haystack);
  return normalize(q)
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => normHay.includes(term));
}

function MenuPageInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { data } = useWiki();

  const [query, setQuery] = useState(sp.get("q") ?? "");
  const [category, setCategory] = useState(sp.get("category") ?? "전체");
  const [status, setStatus] = useState<"all" | "full" | "packaged" | "needs">((sp.get("status") as "all" | "full" | "packaged" | "needs") || "all");
  const [archive, setArchive] = useState(sp.get("archive") === "1");

  // URL 파라미터가 바뀌면(홈에서 검색 등) 상태 동기화
  useEffect(() => {
    setQuery(sp.get("q") ?? "");
    setCategory(sp.get("category") ?? "전체");
    setStatus((sp.get("status") as "all" | "full" | "packaged" | "needs") || "all");
    setArchive(sp.get("archive") === "1");
  }, [sp]);

  const syncUrl = (next: { q?: string; category?: string; status?: string; archive?: boolean }) => {
    const params = new URLSearchParams();
    const nq = next.q ?? query;
    const nc = next.category ?? category;
    const ns = next.status ?? status;
    const na = next.archive ?? archive;
    if (nq.trim()) params.set("q", nq.trim());
    if (nc && nc !== "전체") params.set("category", nc);
    if (ns && ns !== "all") params.set("status", ns);
    if (na) params.set("archive", "1");
    const qs = params.toString();
    router.replace(qs ? `/menu?${qs}` : "/menu", { scroll: false });
  };

  const menus = data.menus;
  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of menus) map.set(m.category, (map.get(m.category) ?? 0) + 1);
    return map;
  }, [menus]);

  const statusCounts = useMemo(() => {
    const c = { all: menus.length, full: 0, packaged: 0, needs: 0 };
    for (const m of menus) c[m.status] += 1;
    return c;
  }, [menus]);

  const contributorMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const m of [...data.menus, ...data.archive]) {
      map.set(m.id, contributorsFor("menu", m.id, data.revisions));
    }
    return map;
  }, [data.menus, data.archive, data.revisions]);

  const source = archive ? data.archive : menus;
  const filtered = useMemo(() => {
    return source.filter((m) => {
      if (!archive) {
        if (category !== "전체" && m.category !== category) return false;
        if (status !== "all" && m.status !== status) return false;
      }
      return matchesQuery(m, query);
    });
  }, [source, archive, category, status, query]);

  const hasFilter = Boolean(query.trim()) || (!archive && (category !== "전체" || status !== "all"));

  const resetFilters = () => {
    setQuery("");
    setCategory("전체");
    setStatus("all");
    syncUrl({ q: "", category: "전체", status: "all" });
  };

  return (
    <div>
      {/* 검색 바 (sticky) */}
      <div className="sticky top-14 z-30 -mx-3 border-b border-ink-100/70 bg-[#F6F6F9]/95 px-3 py-2.5 backdrop-blur-md sm:-mx-4 sm:px-4">
        <div className="flex items-center gap-2 rounded-2xl bg-white px-3 py-1 shadow-card ring-1 ring-ink-200/80 transition focus-within:ring-2 focus-within:ring-brand-400">
          <span className="text-ink-400" aria-hidden>
            🔍
          </span>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") syncUrl({ q: (e.target as HTMLInputElement).value });
            }}
            placeholder={archive ? "숨김 메뉴·미등록 레시피 검색" : "메뉴·재료·조리법 검색 (예: 짜계치, 쫄면)"}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] font-semibold text-ink-900 outline-none placeholder:text-[13px] placeholder:font-normal placeholder:text-ink-400"
            aria-label="메뉴 검색"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                syncUrl({ q: "" });
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-100 text-xs font-bold text-ink-500 active:scale-90"
              aria-label="검색어 지우기"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="pt-3">
        {archive ? (
          <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3">
            <span className="text-lg" aria-hidden>
              🗂
            </span>
            <div className="min-w-0 flex-1 text-xs leading-relaxed text-rose-800">
              <p className="font-extrabold">숨김 아카이브 · {data.archive.length}개</p>
              <p className="text-rose-700/80">
                손님PC판매 X(숨김) 품목 {data.stats.archive.hiddenFromDb}개 + 노션에만 있는 레시피 {data.stats.archive.notionOnly}개입니다. 일반 메뉴 목록(156개)에는 포함되지 않아요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setArchive(false);
                syncUrl({ archive: false });
              }}
              className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-200 active:scale-95"
            >
              ← 일반 메뉴
            </button>
          </div>
        ) : (
          <>
            {/* 카테고리 칩 */}
            <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4">
              <button
                type="button"
                onClick={() => {
                  setCategory("전체");
                  syncUrl({ category: "전체" });
                }}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                  category === "전체" ? "bg-ink-900 text-white shadow-sm" : "bg-white text-ink-600 ring-1 ring-ink-200"
                }`}
              >
                전체 {menus.length}
              </button>
              {CATEGORY_ORDER.filter((c) => categoryCounts.has(c)).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    syncUrl({ category: cat });
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                    category === cat ? "bg-ink-900 text-white shadow-sm" : "bg-white text-ink-600 ring-1 ring-ink-200"
                  }`}
                >
                  {categoryEmoji(cat)} {cat === "신메뉴.이벤트" ? "신메뉴·이벤트" : cat}{" "}
                  <span className={category === cat ? "text-white/70" : "text-ink-400"}>{categoryCounts.get(cat)}</span>
                </button>
              ))}
            </div>

            {/* 상태 필터 */}
            <div className="no-scrollbar -mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4">
              {(
                [
                  { key: "all", label: "전체 상태", count: statusCounts.all },
                  { key: "full", label: "✅ 정식 레시피", count: statusCounts.full },
                  { key: "packaged", label: "📦 완제품·기본조리", count: statusCounts.packaged },
                  { key: "needs", label: "✏️ 레시피 작성 필요", count: statusCounts.needs },
                ] as const
              ).map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    setStatus(s.key);
                    syncUrl({ status: s.key });
                  }}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition active:scale-95 ${
                    status === s.key
                      ? s.key === "needs"
                        ? "bg-amber-500 text-white"
                        : s.key === "full"
                          ? "bg-emerald-600 text-white"
                          : "bg-ink-700 text-white"
                      : "bg-white text-ink-500 ring-1 ring-ink-200"
                  }`}
                >
                  {s.label} {s.count}
                </button>
              ))}
            </div>
          </>
        )}

        {/* 결과 수 */}
        <div className="mt-3 flex items-center justify-between">
          <p className="text-xs font-bold text-ink-500">
            {archive ? "숨김 아카이브" : "레시피"} <span className="text-brand-600">{filtered.length}</span>개
            {query.trim() && <span className="text-ink-400"> · &lsquo;{query.trim()}&rsquo; 검색 결과</span>}
          </p>
          {hasFilter && (
            <button type="button" onClick={resetFilters} className="rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink-500 ring-1 ring-ink-200 active:scale-95">
              필터 초기화
            </button>
          )}
        </div>

        {/* 카드 목록 */}
        {filtered.length > 0 ? (
          <div className="mt-2.5 grid gap-2.5 md:grid-cols-2">
            {filtered.map((m) => (
              <MenuCard key={m.id} menu={m} contributors={contributorMap.get(m.id) ?? []} />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-3xl bg-white px-5 py-10 text-center shadow-card ring-1 ring-ink-100/60">
            <p className="text-4xl" aria-hidden>
              🔎
            </p>
            <p className="mt-3 text-sm font-extrabold text-ink-900">검색 결과가 없어요</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              다른 키워드로 검색하거나 필터를 초기화해 보세요.
              <br />
              {!archive && (
                <>
                  혹시 숨김 메뉴라면{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setArchive(true);
                      syncUrl({ archive: true });
                    }}
                    className="font-bold text-brand-600 underline"
                  >
                    숨김 아카이브
                  </button>
                  를 확인해 보세요.
                </>
              )}
            </p>
            {hasFilter && (
              <button type="button" onClick={resetFilters} className="mt-4 rounded-xl bg-ink-900 px-4 py-2 text-xs font-bold text-white active:scale-95">
                필터 초기화
              </button>
            )}
          </div>
        )}

        {/* 아카이브 토글 */}
        {!archive && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setArchive(true);
                syncUrl({ archive: true });
              }}
              className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-xs font-bold text-ink-500 shadow-card ring-1 ring-ink-100 transition hover:text-ink-800 active:scale-95"
            >
              🗂 숨김 메뉴·미등록 레시피 {data.archive.length}개 보기
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MenuPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ink-400">메뉴를 불러오는 중…</div>}>
      <MenuPageInner />
    </Suspense>
  );
}
