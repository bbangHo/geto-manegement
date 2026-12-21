"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Avatar } from "@/components/Avatar";
import { useWiki } from "@/components/WikiProvider";
import { BADGE_LEGEND, computeContributors } from "@/lib/contributors";
import { relativeTime } from "@/lib/format";
import { requestUnlock } from "@/lib/ui";

function badgeStyle(badge: string): string {
  if (badge.includes("최다")) return "bg-amber-50 text-amber-700 ring-amber-200";
  if (badge.includes("레시피")) return "bg-orange-50 text-orange-700 ring-orange-200";
  if (badge.includes("사진")) return "bg-sky-50 text-sky-700 ring-sky-200";
  if (badge.includes("가이드")) return "bg-violet-50 text-violet-700 ring-violet-200";
  if (badge.includes("재료 지도")) return "bg-sky-50 text-sky-700 ring-sky-200";
  return "bg-emerald-50 text-emerald-700 ring-emerald-200";
}

export default function ContributorsPage() {
  const { data, editUnlocked, authorName } = useWiki();
  const contributors = useMemo(() => computeContributors(data.revisions), [data.revisions]);

  const totals = useMemo(
    () => ({
      people: contributors.length,
      edits: contributors.reduce((s, c) => s + c.edits, 0),
      photos: contributors.reduce((s, c) => s + c.photoCount, 0),
    }),
    [contributors],
  );

  const recentByAuthor = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const r of data.revisions) {
      const arr = map.get(r.authorName) ?? [];
      if (!arr.includes(r.entityTitle)) arr.push(r.entityTitle);
      map.set(r.authorName, arr);
    }
    return map;
  }, [data.revisions]);

  const top = contributors[0];

  return (
    <div className="space-y-4">
      {/* 히어로 */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-600 via-violet-600 to-brand-500 p-5 text-white shadow-card sm:p-7">
        <div className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/10" aria-hidden />
        <div className="pointer-events-none absolute right-6 top-4 text-7xl opacity-20" aria-hidden>
          🏆
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold backdrop-blur-sm">GitHub 스타일 컨트리뷰터</span>
        <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight">기여자 명예의 전당</h1>
        <p className="mt-1.5 max-w-md text-sm font-medium text-white/85">
          PIN을 풀고 레시피·사진·가이드라인·재료 지도를 남긴 알바생들의 이름이 여기에 기록돼요.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { label: "기여자", value: `${totals.people}명`, icon: "🧑‍🍳" },
            { label: "총 편집", value: `${totals.edits}회`, icon: "✏️" },
            { label: "추가한 사진", value: `${totals.photos}장`, icon: "📸" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-white/15 px-3 py-2.5 backdrop-blur-sm">
              <p className="text-[11px] font-semibold text-white/80">
                {s.icon} {s.label}
              </p>
              <p className="text-lg font-extrabold leading-tight">{s.value}</p>
            </div>
          ))}
        </div>
      </section>

      {contributors.length === 0 ? (
        <section className="rounded-3xl bg-white px-5 py-8 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-5xl" aria-hidden>
            🏆
          </p>
          <h2 className="mt-3 text-lg font-extrabold text-ink-900">아직 기여자가 없어요</h2>
          <p className="mt-1 text-sm text-ink-500">첫 번째 기여자가 되어 명예의 전당 1호를 차지해 보세요!</p>

          <div className="mx-auto mt-5 max-w-sm space-y-2 text-left">
            {[
              { n: 1, t: "오른쪽 위 🔒 편집 버튼을 누르고 매장 공용 PIN 입력" },
              { n: 2, t: "기여자 칩·명예의 전당에 표시할 닉네임 입력 (한 번만 입력하면 기억해요)" },
              { n: 3, t: "레시피·사진·가이드라인을 편집하고 저장" },
            ].map((s) => (
              <div key={s.n} className="flex items-start gap-2.5 rounded-2xl bg-ink-50 px-3.5 py-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold text-white">{s.n}</span>
                <p className="text-xs font-semibold leading-relaxed text-ink-700">{s.t}</p>
              </div>
            ))}
          </div>

          {editUnlocked && authorName ? (
            <Link href="/menu?status=needs" className="mt-5 inline-block rounded-xl bg-brand-500 px-5 py-3 text-sm font-bold text-white shadow-sm active:scale-95">
              ✏️ 채울 메뉴 보러 가기
            </Link>
          ) : (
            <button type="button" onClick={() => requestUnlock()} className="mt-5 rounded-xl bg-ink-900 px-5 py-3 text-sm font-bold text-white active:scale-95">
              🔒 PIN 풀고 첫 기여자 되기
            </button>
          )}
          {editUnlocked && authorName && (
            <p className="mt-2 text-[11px] font-semibold text-emerald-600">지금 {authorName}님으로 편집 중이에요. 첫 저장을 남기면 바로 전당에 올라가요!</p>
          )}
        </section>
      ) : (
        <>
          {/* 1위 하이라이트 */}
          {top && (
            <section className="rounded-3xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-card sm:p-5">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar name={top.name} size="xl" />
                  <span className="absolute -right-1 -top-1 text-2xl drop-shadow" aria-hidden>
                    👑
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold tracking-wide text-amber-600">명예의 전당 1위</p>
                  <h2 className="truncate text-xl font-extrabold text-ink-900">{top.name}</h2>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {top.badges.map((b) => (
                      <span key={b} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${badgeStyle(b)}`}>
                        {b}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {[
                  { label: "편집", value: top.edits, icon: "✏️" },
                  { label: "사진", value: top.photoCount, icon: "📸" },
                  { label: "레시피", value: top.menuEdits, icon: "👨‍🍳" },
                  { label: "가이드", value: top.guidelineEdits, icon: "📋" },
                  { label: "재료지도", value: top.storageEdits, icon: "📍" },
                ].map((s) => (
                  <div key={s.label} className="rounded-2xl bg-white/80 px-2 py-2 text-center">
                    <p className="text-[10px] font-bold text-ink-400">
                      {s.icon} {s.label}
                    </p>
                    <p className="text-lg font-extrabold text-ink-900">{s.value}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-center text-[11px] font-semibold text-ink-400">
                {(recentByAuthor.get(top.name) ?? []).slice(0, 3).join(", ")}
                {(recentByAuthor.get(top.name)?.length ?? 0) > 3 ? " 외" : ""} · 최근 {relativeTime(top.lastAt)}
              </p>
            </section>
          )}

          {/* 전체 명단 */}
          <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
            <h2 className="mb-3 text-base font-extrabold text-ink-900">전체 기여자 <span className="text-sm text-ink-400">{contributors.length}명</span></h2>
            <ul className="space-y-2">
              {contributors.map((c, i) => {
                const titles = recentByAuthor.get(c.name) ?? [];
                return (
                  <li key={c.name} className="flex items-start gap-3 rounded-2xl bg-ink-50/60 p-3">
                    <span className="w-5 shrink-0 pt-2 text-center text-sm font-extrabold text-ink-400">{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}</span>
                    <Avatar name={c.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-extrabold text-ink-900">{c.name}</p>
                        <span className="shrink-0 text-[10px] font-semibold text-ink-400">최근 {relativeTime(c.lastAt)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.badges.map((b) => (
                          <span key={b} className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset ${badgeStyle(b)}`}>
                            {b}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] font-semibold text-ink-500">
                        ✏️ 편집 {c.edits} · 📸 사진 {c.photoCount} · 👨‍🍳 레시피 {c.menuEdits} · 📋 가이드 {c.guidelineEdits} · 📍 재료 지도 {c.storageEdits}
                      </p>
                      {titles.length > 0 && (
                        <p className="mt-1 truncate text-[11px] text-ink-400">
                          최근: {titles.slice(0, 3).join(", ")}
                          {titles.length > 3 ? ` 외 ${titles.length - 3}` : ""}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {/* 뱃지 안내 */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <h2 className="text-base font-extrabold text-ink-900">🎖 뱃지 획득 방법</h2>
        <ul className="mt-2.5 space-y-2">
          {BADGE_LEGEND.map((b) => (
            <li key={b.name} className="flex items-center gap-3 rounded-2xl bg-ink-50/60 px-3 py-2.5">
              <span className="text-xl" aria-hidden>
                {b.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-ink-800">{b.name}</p>
                <p className="text-[11px] text-ink-500">{b.desc}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-400">
          기여 기록은 편집 역사(revisions)의 <b>닉네임(author_name)</b>과 <b>추가한 사진 수</b>를 기준으로 자동 집계돼요.
          {data.mode === "local" && " 지금은 이 브라우저에 저장된 기록만 집계돼요."}
        </p>
      </section>
    </div>
  );
}
