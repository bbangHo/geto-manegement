"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ContributorChips } from "@/components/ContributorChips";
import { RecipeEditor } from "@/components/RecipeEditor";
import { RecipeStoragePins } from "@/components/RecipeStoragePins";
import { RecipeFocusMode } from "@/components/RecipeFocusMode";
import { StepTimer } from "@/components/StepTimer";
import { Pill, StatusBadge } from "@/components/StatusBadge";
import { useWiki } from "@/components/WikiProvider";
import { contributorsFor } from "@/lib/contributors";
import { categoryEmoji, relativeTime, won } from "@/lib/format";
import { requestUnlock } from "@/lib/ui";

export default function RecipeDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(Array.isArray(params.id) ? params.id[0] : params.id);
  const { data, editUnlocked, authorName, revisionCountFor } = useWiki();
  const [editing, setEditing] = useState(false);
  const [focus, setFocus] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const menu = useMemo(() => [...data.menus, ...data.archive].find((m) => m.id === id), [data.menus, data.archive, id]);

  useEffect(() => {
    if (!editUnlocked) setEditing(false);
  }, [editUnlocked]);

  if (!menu) {
    return (
      <div className="rounded-3xl bg-white px-5 py-12 text-center shadow-card ring-1 ring-ink-100/60">
        <p className="text-4xl" aria-hidden>
          🍽️
        </p>
        <h1 className="mt-3 text-lg font-extrabold text-ink-900">레시피를 찾을 수 없어요</h1>
        <p className="mt-1 text-sm text-ink-500">메뉴 목록에서 다시 찾아보세요.</p>
        <Link href="/menu" className="mt-5 inline-block rounded-xl bg-ink-900 px-5 py-2.5 text-sm font-bold text-white">
          레시피 목록으로
        </Link>
      </div>
    );
  }

  if (editing) {
    return (
      <div>
        <button type="button" onClick={() => setEditing(false)} className="mb-3 inline-flex items-center gap-1 text-xs font-bold text-ink-500">
          ← 편집 취소하고 돌아가기
        </button>
        <RecipeEditor menu={menu} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
      </div>
    );
  }

  const contributors = contributorsFor("menu", menu.id, data.revisions);
  const revCount = revisionCountFor("menu", menu.id);
  const steps = menu.steps || [];
  const photoCountInSteps = steps.filter((s) => s.photo).length;

  return (
    <div className="space-y-4">
      {/* 상단 내비 */}
      <div className="flex items-center justify-between">
        <Link href={menu.archived ? "/menu?archive=1" : "/menu"} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink-600 shadow-sm ring-1 ring-ink-100 active:scale-95">
          ← {menu.archived ? "숨김 아카이브" : "레시피 목록"}
        </Link>
        <Link href={`/history?entity=menu:${menu.id}`} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink-600 shadow-sm ring-1 ring-ink-100 active:scale-95">
          🕘 역사 {revCount}건
        </Link>
      </div>

      {menu.archived && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold leading-relaxed text-rose-700">
          🗂 <b>숨김 아카이브</b> · {menu.archiveReason || "손님PC판매 X"} — 현재 일반 메뉴 목록(156개)에는 표시되지 않는 메뉴입니다.
        </div>
      )}

      {/* 대표 사진 */}
      <div className="relative overflow-hidden rounded-3xl bg-ink-100 shadow-card">
        {menu.thumb ? (
          <button type="button" onClick={() => setLightbox(menu.thumb)} className="block w-full" aria-label="대표 사진 크게 보기">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={menu.thumb} alt={menu.name} className="aspect-[16/10] w-full object-cover" />
          </button>
        ) : (
          <div className="flex aspect-[16/10] w-full items-center justify-center text-6xl opacity-40">{categoryEmoji(menu.category)}</div>
        )}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
          <StatusBadge status={menu.status} size="md" />
          {menu.archived && <Pill tone="rose">숨김</Pill>}
          {menu.cupGuide && <Pill tone="brand">🥤 기준선 1·2·3</Pill>}
        </div>
        <button
          type="button"
          onClick={() => {
            if (!editUnlocked) requestUnlock();
            else setEditing(true);
          }}
          className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-ink-900/85 px-3.5 py-2 text-xs font-bold text-white shadow-lg backdrop-blur transition active:scale-95"
        >
          {editUnlocked ? "✏️ 레시피 편집" : "🔒 편집하려면 PIN"}
        </button>
      </div>

      {/* 제목/기본 정보 */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-ink-500">
          <span className="rounded-full bg-ink-100 px-2.5 py-1">
            {categoryEmoji(menu.category)} {menu.category}
          </span>
          {menu.price != null && <span className="rounded-full bg-brand-50 px-2.5 py-1 text-brand-700">{won(menu.price)}</span>}
          {menu.sideMenu && <Pill tone="blue">사이드메뉴 선택</Pill>}
          {menu.productId != null && <span className="text-[11px] font-semibold text-ink-300">상품번호 {menu.productId}</span>}
        </div>
        <h1 className="mt-2.5 text-[24px] font-extrabold leading-tight tracking-tight text-ink-900">{menu.name}</h1>
        {menu.summary && <p className="mt-2 text-[15px] font-semibold leading-relaxed text-ink-600">{menu.summary}</p>}
        {menu.badges?.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {menu.badges.map((b) => (
              <span key={b} className="rounded-full bg-violet-50 px-2.5 py-1 text-[11px] font-bold text-violet-700 ring-1 ring-inset ring-violet-200">
                {b}
              </span>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
          <ContributorChips names={contributors} size="sm" label="기여" emptyText="📖 매장 기본 매뉴얼 — 아직 편집 기여 없음" />
          {menu.updatedAt && <span className="text-[11px] font-semibold text-ink-400">마지막 수정 {relativeTime(menu.updatedAt)}</span>}
        </div>
      </section>

      {/* 기준선 안내 */}
      {menu.cupGuide && (
        <Link
          href="/guide?tab=cup-guide"
          className="flex items-center gap-3 rounded-3xl border-2 border-brand-200 bg-brand-50/70 p-3 transition active:scale-[0.99]"
        >
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-white p-1.5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/notion/cup-guide.jpg" alt="신버전 투명컵 기준선 1·2·3" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold text-brand-800">🥤 신버전 투명컵 기준선 1 · 2 · 3</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-600">
              기준 1 = 얼음 가득 · 기준 3 = 물 50%. 계량 전에 기준선 이미지를 꼭 확인하세요.
            </p>
          </div>
          <span className="text-ink-400" aria-hidden>
            ›
          </span>
        </Link>
      )}

      {menu.note && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
          <span className="font-extrabold">📌 참고 </span>
          {menu.note}
        </div>
      )}

      {/* 이 메뉴 재료 위치 (재료 지도 핀 연동) */}
      <RecipeStoragePins menu={menu} />

      {/* 재료 */}
      {menu.ingredients?.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
          <h2 className="text-base font-extrabold text-ink-900">🧺 재료 · 도구</h2>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {menu.ingredients.map((ing, i) => (
              <span key={`${ing}-${i}`} className="rounded-xl bg-ink-50 px-3 py-1.5 text-[13px] font-semibold text-ink-700 ring-1 ring-inset ring-ink-100">
                {ing}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* 조리 단계 */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink-900">
            👨‍🍳 조리 단계 <span className="text-sm font-bold text-ink-400">{steps.length}</span>
            {photoCountInSteps > 0 && <span className="ml-1 text-xs font-bold text-ink-400">· 📷 {photoCountInSteps}</span>}
          </h2>
          {steps.length > 0 && (
            <button
              type="button"
              onClick={() => setFocus(true)}
              className="flex items-center gap-1.5 rounded-full bg-ink-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition active:scale-95"
            >
              ▶ 단계별 모드
            </button>
          )}
        </div>

        {steps.length === 0 ? (
          <div className="mt-3 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/60 px-4 py-6 text-center">
            <p className="text-3xl" aria-hidden>
              ✏️
            </p>
            <p className="mt-2 text-sm font-extrabold text-ink-900">아직 레시피가 없어요</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-500">
              아는 조리법이나 사진이 있다면 위키를 채워 주세요.
              <br />
              남긴 닉네임은 이 레시피의 기여자 칩과 🏆 명예의 전당에 올라가요.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!editUnlocked) requestUnlock();
                else setEditing(true);
              }}
              className="mt-3 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm active:scale-95"
            >
              {editUnlocked ? "✏️ 레시피 작성하기" : "🔒 PIN 풀고 레시피 작성하기"}
            </button>
          </div>
        ) : (
          <ol className="mt-3 space-y-2.5">
            {steps.map((s, idx) => (
              <li key={s.id} className="rounded-2xl border border-ink-100 bg-ink-50/50 p-3">
                <div className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-500 text-sm font-extrabold text-white">{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap text-[15px] font-semibold leading-relaxed text-ink-800">{s.text}</p>
                    {s.tip && <p className="mt-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs font-semibold leading-relaxed text-amber-800">💡 {s.tip}</p>}
                    {s.timerSec ? (
                      <div className="mt-2">
                        <StepTimer seconds={s.timerSec} compact />
                      </div>
                    ) : null}
                    {s.photo && (
                      <button type="button" onClick={() => setLightbox(s.photo!)} className="mt-2 block w-full overflow-hidden rounded-2xl bg-ink-100" aria-label="단계 사진 크게 보기">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={s.photo} alt={`${idx + 1}단계 사진`} className="max-h-64 w-full object-cover" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* 팁 */}
      {menu.tips?.length > 0 && (
        <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-4">
          <h2 className="text-sm font-extrabold text-amber-900">💡 꼭 기억할 팁</h2>
          <ul className="mt-2 space-y-1.5">
            {menu.tips.map((t, i) => (
              <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-amber-900">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 역사/기여 */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-ink-900">📜 이 레시피의 역사</p>
          <p className="mt-0.5 text-xs text-ink-500">
            {revCount > 0 ? `편집 ${revCount}건 · 언제든 이전 버전으로 되돌릴 수 있어요.` : "아직 편집 역사가 없어요. 첫 편집을 남겨 보세요!"}
          </p>
        </div>
        <Link href={`/history?entity=menu:${menu.id}`} className="rounded-xl bg-ink-100 px-4 py-2 text-xs font-bold text-ink-700 active:scale-95">
          역사 보기 →
        </Link>
      </section>

      {/* 단계별 모드 */}
      {focus && steps.length > 0 && (
        <RecipeFocusMode title={menu.name} thumb={menu.thumb} steps={steps} onClose={() => setFocus(false)} />
      )}

      {/* 사진 라이트박스 */}
      {lightbox && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 p-4" onClick={() => setLightbox(null)} role="dialog" aria-modal="true" aria-label="사진 크게 보기">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt={menu.name} className="max-h-[88vh] max-w-full rounded-2xl object-contain shadow-2xl" />
          <button type="button" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-lg text-white" aria-label="닫기">
            ✕
          </button>
        </div>
      )}

      {/* 하단 편집 유도 (모바일에서 한 번 더) */}
      {editUnlocked && authorName && (
        <p className="pb-2 text-center text-[11px] font-semibold text-ink-400">
          ✏️ {authorName}님으로 편집 중 · 변경 사항은 역사에 기록됩니다
        </p>
      )}
    </div>
  );
}
