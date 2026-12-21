"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { useWiki } from "@/components/WikiProvider";
import { fullTime, relativeTime } from "@/lib/format";
import type { MenuItem, Revision } from "@/lib/types";
import type { StoragePin, StorageZone } from "@/lib/storage";
import { requestUnlock } from "@/lib/ui";

function actionTone(action: string): string {
  if (action.includes("삭제")) return "bg-rose-50 text-rose-700 ring-rose-200";
  if (action.includes("복구") || action.includes("되돌리기")) return "bg-violet-50 text-violet-700 ring-violet-200";
  if (action.includes("추가")) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (action.includes("순서")) return "bg-sky-50 text-sky-700 ring-sky-200";
  if (action.includes("사진")) return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-ink-100 text-ink-600 ring-ink-200";
}

function snapshotSummary(r: Revision): string | null {
  if (r.entityType === "menu") {
    const m = r.snapshot as MenuItem;
    if (m && Array.isArray(m.steps)) {
      return `단계 ${m.steps.length}개 · 재료 ${m.ingredients?.length ?? 0}개 · 사진 ${
        (m.steps.filter((s) => s.photo).length + (m.thumb ? 1 : 0))
      }장`;
    }
  }
  if (r.entityType === "storage") {
    const snap = r.snapshot as Partial<StoragePin & StorageZone> | null;
    if (snap && typeof snap.x === "number" && typeof snap.y === "number") {
      return `핀 위치 (${Math.round(snap.x)}%, ${Math.round(snap.y)}%)`;
    }
    if (snap && typeof snap.imageUrl === "string") {
      return `구역 사진: ${snap.imageUrl.split("/").pop() ?? snap.imageUrl}`;
    }
  }
  return null;
}

function HistoryInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { data, editUnlocked, restoreRevision, showToast, authorName } = useWiki();
  const entityParam = sp.get("entity") || "";
  const [typeFilter, setTypeFilter] = useState<"all" | "menu" | "guideline" | "storage">("all");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const revisions = data.revisions;

  const entityTitle = useMemo(() => {
    if (!entityParam) return "";
    const r = revisions.find((x) => `${x.entityType}:${x.entityId}` === entityParam);
    return r?.entityTitle || entityParam;
  }, [entityParam, revisions]);

  const filtered = useMemo(() => {
    return revisions.filter((r) => {
      if (entityParam && `${r.entityType}:${r.entityId}` !== entityParam) return false;
      if (typeFilter !== "all" && r.entityType !== typeFilter) return false;
      return true;
    });
  }, [revisions, entityParam, typeFilter]);

  const setEntity = (next: string) => {
    if (next) router.replace(`/history?entity=${encodeURIComponent(next)}`, { scroll: false });
    else router.replace("/history", { scroll: false });
  };

  const entityHref = (r: Revision) => {
    if (r.entityType === "menu") return `/recipe/${r.entityId}`;
    if (r.entityType === "storage") return "/storage";
    if (r.entityId === "order") return "/guide";
    return `/guide?tab=${encodeURIComponent(r.entityId)}`;
  };

  const onRestore = async (r: Revision) => {
    if (!editUnlocked) {
      requestUnlock();
      return;
    }
    setBusyId(r.id);
    const res = await restoreRevision(r.id);
    setBusyId(null);
    setConfirmId(null);
    if (res.ok) showToast(`'${r.entityTitle}'을(를) ${r.authorName}님의 ${r.createdAt} 버전으로 복구했어요. 복구 기록도 역사에 남았어요.`);
    else showToast(res.error || "버전 복구에 실패했어요.", "error");
  };

  return (
    <div>
      <div className="mb-3">
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900">🕘 편집 역사</h1>
        <p className="mt-0.5 text-xs font-semibold text-ink-500">
          나무위키처럼 모든 편집이 기록되고, 언제든 이전 버전으로 되돌릴 수 있어요.
        </p>
      </div>

      {entityParam && (
        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-brand-200 bg-brand-50 px-3.5 py-2.5">
          <span className="min-w-0 flex-1 truncate text-xs font-bold text-brand-800">📄 문서 필터: {entityTitle}</span>
          <button type="button" onClick={() => setEntity("")} className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200 active:scale-95">
            필터 해제 ✕
          </button>
        </div>
      )}

      {/* 필터 */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {(
            [
              { k: "all", label: `전체 ${revisions.length}` },
              { k: "menu", label: `📖 레시피 ${revisions.filter((r) => r.entityType === "menu").length}` },
              { k: "guideline", label: `📋 가이드 ${revisions.filter((r) => r.entityType === "guideline").length}` },
              { k: "storage", label: `📍 재료 지도 ${revisions.filter((r) => r.entityType === "storage").length}` },
            ] as const
          ).map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setTypeFilter(f.k)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                typeFilter === f.k ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] font-bold text-ink-400">
          {filtered.length}건{data.mode === "local" ? " · 이 브라우저 저장 기록" : ""}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white px-5 py-12 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-4xl" aria-hidden>
            🕘
          </p>
          <h2 className="mt-3 text-base font-extrabold text-ink-900">{revisions.length === 0 ? "아직 편집 역사가 없어요" : "조건에 맞는 역사가 없어요"}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-500">
            {revisions.length === 0 ? (
              <>
                PIN을 풀고 레시피나 가이드라인을 편집하면
                <br />
                모든 변경이 여기에 순서대로 쌓여요.
              </>
            ) : (
              "필터를 바꿔서 다시 확인해 보세요."
            )}
          </p>
          {revisions.length === 0 && (
            <Link href="/menu?status=needs" className="mt-4 inline-block rounded-xl bg-ink-900 px-4 py-2.5 text-xs font-bold text-white">
              채울 메뉴 보러 가기
            </Link>
          )}
        </div>
      ) : (
        <ol className="relative space-y-2.5 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-0.5 before:bg-ink-200 sm:before:left-[23px]">
          {filtered.map((r) => {
            const snap = snapshotSummary(r);
            const confirming = confirmId === r.id;
            return (
              <li key={r.id} className="relative pl-11 sm:pl-14">
                <div className="absolute left-0 top-3 sm:left-1">
                  <Avatar name={r.authorName} size="md" />
                </div>
                <div className="rounded-2xl bg-white p-3.5 shadow-card ring-1 ring-ink-100/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-ink-900">{r.authorName}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${actionTone(r.action)}`}>{r.action}</span>
                    {r.photoCount > 0 && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 ring-1 ring-inset ring-sky-200">📷 사진 +{r.photoCount}</span>}
                    <span className="ml-auto text-[11px] font-semibold text-ink-400" title={fullTime(r.createdAt)}>
                      {relativeTime(r.createdAt)}
                    </span>
                  </div>

                  <Link href={entityHref(r)} className="mt-1.5 block text-[15px] font-extrabold text-ink-900 hover:text-brand-600">
                    {r.entityType === "menu" ? "📖" : r.entityType === "storage" ? "📍" : "📋"} {r.entityTitle}
                    {r.entityId === "order" ? "" : " →"}
                  </Link>
                  {r.summary && <p className="mt-1 text-xs leading-relaxed text-ink-600">💬 {r.summary}</p>}
                  {snap && <p className="mt-1 text-[11px] font-semibold text-ink-400">{snap}</p>}

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-ink-100 pt-2.5">
                    <span className="text-[10px] font-semibold text-ink-300">{fullTime(r.createdAt)}</span>
                    <div className="ml-auto flex items-center gap-1.5">
                      <Link href={entityHref(r)} className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200 active:scale-95">
                        문서 보기
                      </Link>
                      {r.entityType === "storage" || (r.entityType === "guideline" && r.entityId === "order") ? null : editUnlocked ? (
                        <button
                          type="button"
                          onClick={() => setConfirmId(confirming ? null : r.id)}
                          disabled={busyId === r.id}
                          className="rounded-lg bg-violet-50 px-2.5 py-1.5 text-[11px] font-bold text-violet-700 ring-1 ring-violet-200 active:scale-95 disabled:opacity-50"
                        >
                          ↩️ 이 버전으로 되돌리기
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => requestUnlock()}
                          className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[11px] font-bold text-ink-400 ring-1 ring-ink-200 active:scale-95"
                        >
                          🔒 버전 복구
                        </button>
                      )}
                    </div>
                  </div>

                  {confirming && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2.5">
                      <p className="min-w-0 flex-1 text-[11px] font-semibold leading-relaxed text-violet-800">
                        <b>{authorName || "내"}</b> 이름으로 이 버전의 내용을 복구할까요? 복구한 사실과 이전 버전은 모두 역사에 그대로 남아요.
                      </p>
                      <button type="button" onClick={() => setConfirmId(null)} className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-ink-500 ring-1 ring-ink-200">
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => onRestore(r)}
                        disabled={busyId === r.id}
                        className="rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-bold text-white active:scale-95 disabled:opacity-50"
                      >
                        {busyId === r.id ? "복원 중…" : "복원하기"}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ink-400">역사를 불러오는 중…</div>}>
      <HistoryInner />
    </Suspense>
  );
}
