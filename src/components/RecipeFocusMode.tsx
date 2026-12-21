"use client";

import { useEffect, useRef, useState } from "react";
import type { RecipeStep } from "@/lib/types";
import { StepTimer } from "./StepTimer";

export function RecipeFocusMode({
  title,
  thumb,
  steps,
  onClose,
}: {
  title: string;
  thumb?: string | null;
  steps: RecipeStep[];
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);
  const total = steps.length;
  const step = steps[index];

  const go = (dir: -1 | 1) => setIndex((i) => Math.min(total - 1, Math.max(0, i + dir)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, onClose]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  if (!step) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-ink-900 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} 단계별 조리`}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        touchX.current = null;
      }}
    >
      {/* 상단 바 */}
      <div className="flex items-center gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg active:scale-90"
          aria-label="닫기"
        >
          ✕
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-white/90">{title}</p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-brand-400 transition-all duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} />
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs font-bold tabular-nums">
          {index + 1} / {total}
        </span>
      </div>

      {/* 본문 */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <div key={step.id} className="mx-auto max-w-xl animate-pop">
          <div className="overflow-hidden rounded-3xl bg-white/5">
            {step.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={step.photo} alt={`${index + 1}단계 사진`} className="max-h-[42vh] w-full object-contain bg-black/30" />
            ) : thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumb} alt={title} className="max-h-[30vh] w-full object-cover opacity-80" />
            ) : null}
          </div>
          <div className="mt-5 flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-500 text-xl font-extrabold text-white">{index + 1}</span>
            <p className="pt-1 text-[21px] font-extrabold leading-snug">{step.text}</p>
          </div>
          {step.tip && (
            <div className="mt-4 rounded-2xl bg-amber-400/15 px-4 py-3 text-sm font-semibold leading-relaxed text-amber-100 ring-1 ring-amber-300/30">
              💡 {step.tip}
            </div>
          )}
          {step.timerSec ? (
            <div className="mt-4 text-ink-900">
              <StepTimer seconds={step.timerSec} />
            </div>
          ) : null}
        </div>
      </div>

      {/* 하단 컨트롤 */}
      <div className="border-t border-white/10 bg-ink-900/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto flex max-w-xl items-center gap-2.5">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            className="h-14 flex-1 rounded-2xl bg-white/10 text-base font-bold text-white transition active:scale-[0.98] disabled:opacity-30"
          >
            ← 이전
          </button>
          {index < total - 1 ? (
            <button
              type="button"
              onClick={() => go(1)}
              className="h-14 flex-[2] rounded-2xl bg-brand-500 text-base font-extrabold text-white shadow-lg transition active:scale-[0.98]"
            >
              다음 단계 →
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="h-14 flex-[2] rounded-2xl bg-emerald-500 text-base font-extrabold text-white shadow-lg transition active:scale-[0.98]"
            >
              ✓ 조리 완료!
            </button>
          )}
        </div>
        <p className="mt-2 text-center text-[11px] text-white/40">좌우로 밀어도 단계가 넘어가요</p>
      </div>
    </div>
  );
}
