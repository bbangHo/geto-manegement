"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWiki } from "@/components/WikiProvider";
import {
  formatDwell,
  formatPageLabel,
  type AnalyticsRange,
  type AnalyticsResponse,
  type AnalyticsSession,
} from "@/lib/analytics";
import { fullTime, relativeTime } from "@/lib/format";

const RANGE_TABS: { key: AnalyticsRange; label: string }[] = [
  { key: "1d", label: "오늘" },
  { key: "7d", label: "7일" },
  { key: "30d", label: "30일" },
  { key: "all", label: "전체" },
];

const MAX_VISIBLE_PAGES = 12;

function num(n: number): string {
  return Number(n || 0).toLocaleString("ko-KR");
}

function isLinkablePath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/analytics");
}

function SessionCard({ session, label }: { session: AnalyticsSession; label: (path: string) => string }) {
  const isMobile = session.deviceType !== "desktop";
  return (
    <li className="rounded-2xl bg-ink-50/60 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${
            isMobile
              ? "bg-sky-50 text-sky-700 ring-sky-200"
              : "bg-violet-50 text-violet-700 ring-violet-200"
          }`}
        >
          {isMobile ? "📱 모바일" : "💻 PC"}
        </span>
        <span className="text-sm font-extrabold text-ink-900">{session.actorName || "익명"}</span>
        <span className="ml-auto text-[11px] font-semibold text-ink-400" title={fullTime(session.lastAt)}>
          {relativeTime(session.startedAt)} 시작
        </span>
      </div>
      <p className="mt-1 text-[11px] font-semibold text-ink-400">
        {fullTime(session.startedAt)} · 총 체류 <b className="text-ink-600">{formatDwell(session.totalDwellMs)}</b> ·{" "}
        {session.steps.length}개 화면
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {session.steps.map((step, i) => (
          <Fragment key={`${step.enteredAt}-${i}`}>
            {i > 0 && (
              <span className="text-[11px] font-bold text-ink-300" aria-hidden>
                →
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink-700 ring-1 ring-ink-200">
              {label(step.path)}
              <span className="font-extrabold text-brand-600">({formatDwell(step.durationMs)})</span>
            </span>
          </Fragment>
        ))}
      </div>
    </li>
  );
}

export default function AnalyticsPage() {
  const { data: wikiData } = useWiki();
  const [range, setRange] = useState<AnalyticsRange>("1d");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; note?: string } | null>(null);
  const reqIdRef = useRef(0);

  const menusMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of wikiData.menus) map.set(m.id, m.name);
    for (const m of wikiData.archive) map.set(m.id, m.name);
    return map;
  }, [wikiData.menus, wikiData.archive]);

  const label = useCallback((path: string) => formatPageLabel(path, menusMap), [menusMap]);

  const load = useCallback(async (nextRange: AnalyticsRange) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analytics?range=${encodeURIComponent(nextRange)}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as
        | (Partial<AnalyticsResponse> & { ok?: boolean; error?: string; note?: string })
        | null;
      if (reqId !== reqIdRef.current) return;
      if (!res.ok || !json || json.ok !== true) {
        setData(null);
        setError({
          message: json?.error || (res.ok ? "unknown-error" : `http-${res.status}`),
          note: json?.note,
        });
        return;
      }
      setData(json as AnalyticsResponse);
    } catch {
      if (reqId !== reqIdRef.current) return;
      setData(null);
      setError({ message: "network-error" });
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load]);

  const summary = data?.summary;
  const maxViews = useMemo(() => Math.max(1, ...(data?.pages ?? []).map((p) => p.views)), [data]);
  const maxTransition = useMemo(() => Math.max(1, ...(data?.transitions ?? []).map((t) => t.count)), [data]);
  const rangeLabel = RANGE_TABS.find((r) => r.key === range)?.label ?? "오늘";

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900">📊 화면 분석</h1>
        <p className="mt-0.5 text-xs font-semibold text-ink-500">
          사용자가 어느 화면에 얼마나 머물고, 어디로 이동했는지 보여줘요.
        </p>
      </div>

      {/* 기간 선택 + 새로고침 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5">
          {RANGE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setRange(t.key)}
              className={`rounded-full px-3.5 py-1.5 text-[12px] font-bold transition active:scale-95 ${
                range === t.key ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void load(range)}
          disabled={loading}
          className="ml-auto rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-ink-600 ring-1 ring-ink-200 transition active:scale-95 disabled:opacity-50"
        >
          {loading ? "⏳ 불러오는 중…" : "🔄 새로고침"}
        </button>
      </div>

      {error ? (
        <section className="rounded-3xl bg-white px-5 py-10 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-4xl" aria-hidden>
            📊
          </p>
          <h2 className="mt-3 text-base font-extrabold text-ink-900">분석 데이터를 불러오지 못했어요</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            {error.message === "analytics-table-missing"
              ? "방문 기록 테이블(page_events)이 아직 만들어지지 않았어요."
              : error.message === "network-error"
                ? "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요."
                : "잠시 후 다시 시도해 주세요."}
          </p>
          {error.note && (
            <p className="mx-auto mt-2 max-w-sm rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-relaxed text-amber-800 ring-1 ring-amber-200">
              {error.note}
            </p>
          )}
          <button
            type="button"
            onClick={() => void load(range)}
            disabled={loading}
            className="mt-4 rounded-xl bg-ink-900 px-4 py-2.5 text-xs font-bold text-white active:scale-95 disabled:opacity-50"
          >
            {loading ? "불러오는 중…" : "다시 시도"}
          </button>
        </section>
      ) : !data || !summary ? (
        <section className="rounded-3xl bg-white px-5 py-12 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-sm font-semibold text-ink-400">분석 데이터를 불러오는 중…</p>
        </section>
      ) : (
        <>
          {/* 1. 핵심 지표 */}
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { icon: "👀", label: "총 조회수", value: num(summary.totalViews), sub: "화면 진입 기준" },
              { icon: "🚶", label: "방문 세션", value: num(summary.uniqueSessions), sub: "탭 세션 기준" },
              { icon: "🧑", label: "고유 방문자", value: num(summary.uniqueVisitors), sub: "브라우저 기준" },
              {
                icon: "⏱️",
                label: "평균 체류시간",
                value: formatDwell(summary.avgDwellMs),
                sub: `총 체류 ${formatDwell(summary.totalDwellMs)}`,
              },
            ].map((c) => (
              <div key={c.label} className="rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-ink-100/60">
                <p className="text-[11px] font-bold text-ink-400">
                  {c.icon} {c.label}
                </p>
                <p className="mt-1 text-[19px] font-extrabold leading-tight tracking-tight text-ink-900">{c.value}</p>
                <p className="mt-0.5 text-[10px] font-semibold text-ink-400">{c.sub}</p>
              </div>
            ))}
          </section>

          <p className="px-1 text-[11px] font-semibold text-ink-400">
            {fullTime(data.generatedAt)} · {rangeLabel} 기준
            {data.truncated && (
              <span className="ml-1 text-amber-600">· 데이터가 많아 최근 5,000건만 집계했어요</span>
            )}
          </p>

          {/* 2. 페이지별 조회 & 체류시간 */}
          <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
            <div className="mb-3 flex items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-ink-900">📄 페이지별 조회 &amp; 체류시간</h2>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-400">조회수 순 · 막대는 최다 조회 화면 대비 비율</p>
              </div>
              <span className="shrink-0 text-[11px] font-bold text-ink-400">{data.pages.length}개 화면</span>
            </div>
            {data.pages.length === 0 ? (
              <p className="rounded-2xl bg-ink-50/60 px-4 py-8 text-center text-xs font-semibold text-ink-400">
                아직 기록된 페이지 조회가 없어요.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {data.pages.slice(0, MAX_VISIBLE_PAGES).map((p, i) => {
                  const pct = Math.max(4, Math.round((p.views / maxViews) * 100));
                  return (
                    <li key={p.path} className="rounded-2xl bg-ink-50/60 p-3">
                      <div className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-center text-[11px] font-extrabold text-ink-400">{i + 1}</span>
                        {isLinkablePath(p.path) ? (
                          <Link
                            href={p.path}
                            className="min-w-0 flex-1 truncate text-sm font-extrabold text-ink-900 hover:text-brand-600"
                          >
                            {label(p.path)}
                          </Link>
                        ) : (
                          <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-ink-900">{label(p.path)}</span>
                        )}
                        <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-extrabold text-brand-700 ring-1 ring-inset ring-brand-200">
                          {num(p.views)}회
                        </span>
                      </div>
                      <div className="ml-7 mt-2 h-2 overflow-hidden rounded-full bg-ink-200/60">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="ml-7 mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-ink-500">
                        <span>
                          ⏱️ 평균 <b className="text-ink-700">{formatDwell(p.avgDwellMs)}</b>
                        </span>
                        <span>
                          총 <b className="text-ink-700">{formatDwell(p.totalDwellMs)}</b>
                        </span>
                        <span>
                          🚶 세션 <b className="text-ink-700">{num(p.uniqueSessions)}</b>
                        </span>
                        <span className="min-w-0 truncate text-[10px] text-ink-300">{p.path}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {data.pages.length > MAX_VISIBLE_PAGES && (
              <p className="mt-3 text-center text-[11px] font-semibold text-ink-400">
                조회수 상위 {MAX_VISIBLE_PAGES}개만 표시 · 나머지 {data.pages.length - MAX_VISIBLE_PAGES}개 화면
              </p>
            )}
          </section>

          {/* 3. 이동 경로 TOP */}
          <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
            <div className="mb-3">
              <h2 className="text-base font-extrabold text-ink-900">🔀 이동 경로 TOP</h2>
              <p className="mt-0.5 text-[11px] font-semibold text-ink-400">
                어느 화면에서 어디로 이동했는지 · 출발 → 도착 (상위 10개)
              </p>
            </div>
            {data.transitions.length === 0 ? (
              <p className="rounded-2xl bg-ink-50/60 px-4 py-8 text-center text-xs font-semibold text-ink-400">
                아직 기록된 화면 이동이 없어요. 두 화면 이상 둘러보면 여기에 쌓여요.
              </p>
            ) : (
              <ol className="space-y-2">
                {data.transitions.map((t, i) => {
                  const pct = Math.max(6, Math.round((t.count / maxTransition) * 100));
                  return (
                    <li key={`${t.from}->${t.to}`} className="rounded-2xl bg-ink-50/60 p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="w-5 shrink-0 text-center text-[11px] font-extrabold text-ink-400">{i + 1}</span>
                        <span className="max-w-[42%] truncate rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-ink-700 ring-1 ring-ink-200">
                          {label(t.from)}
                        </span>
                        <span className="text-xs font-extrabold text-ink-400" aria-hidden>
                          →
                        </span>
                        <span className="max-w-[42%] truncate rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-extrabold text-brand-700 ring-1 ring-inset ring-brand-200">
                          {label(t.to)}
                        </span>
                        <span className="ml-auto shrink-0 text-xs font-extrabold text-ink-700">{num(t.count)}회</span>
                      </div>
                      <div className="mt-2 ml-7 h-1.5 overflow-hidden rounded-full bg-ink-200/60">
                        <div className="h-full rounded-full bg-violet-500" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* 4. 최근 방문 타임라인 */}
          <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
            <div className="mb-3 flex items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-ink-900">🕒 최근 방문 타임라인</h2>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-400">
                  최근 {data.sessions.length}개 세션 · 화면별 체류시간 순서
                </p>
              </div>
            </div>
            {data.sessions.length === 0 ? (
              <p className="rounded-2xl bg-ink-50/60 px-4 py-8 text-center text-xs font-semibold text-ink-400">
                아직 기록된 방문 세션이 없어요.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {data.sessions.map((s) => (
                  <SessionCard key={`${s.sessionId}-${s.startedAt}`} session={s} label={label} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
