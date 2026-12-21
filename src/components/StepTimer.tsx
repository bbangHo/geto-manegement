"use client";

import { useEffect, useRef, useState } from "react";
import { formatTimer } from "@/lib/format";

export function StepTimer({ seconds, compact = false }: { seconds: number; compact?: boolean }) {
  const [remaining, setRemaining] = useState(seconds);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endAtRef = useRef<number>(0);

  useEffect(() => {
    setRemaining(seconds);
    setRunning(false);
    setDone(false);
  }, [seconds]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) {
        setRunning(false);
        setDone(true);
      }
    };
    const id = setInterval(tick, 250);
    tick();
    return () => clearInterval(id);
  }, [running]);

  const start = () => {
    endAtRef.current = Date.now() + remaining * 1000;
    setDone(false);
    setRunning(true);
  };
  const pause = () => setRunning(false);
  const reset = () => {
    setRunning(false);
    setDone(false);
    setRemaining(seconds);
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={running ? pause : start}
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
          done ? "bg-rose-500 text-white animate-pulse" : running ? "bg-ink-800 text-white" : "bg-brand-100 text-brand-700"
        }`}
      >
        <span aria-hidden>⏱</span>
        {done ? "시간 종료!" : `${running ? "일시정지" : "타이머"} ${formatTimer(remaining)}`}
      </button>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 rounded-2xl border px-3 py-2 ${
        done ? "border-rose-300 bg-rose-50" : "border-brand-200 bg-brand-50/60"
      }`}
    >
      <span className="text-lg" aria-hidden>
        ⏱
      </span>
      <span className={`font-mono text-xl font-bold tabular-nums ${done ? "text-rose-600" : "text-ink-800"}`}>
        {formatTimer(remaining)}
      </span>
      {done ? (
        <span className="text-sm font-bold text-rose-600">시간 종료!</span>
      ) : (
        <span className="text-xs text-ink-500">타이머</span>
      )}
      <div className="ml-auto flex items-center gap-1.5">
        {!running ? (
          <button type="button" onClick={start} className="rounded-full bg-brand-500 px-3.5 py-1.5 text-xs font-bold text-white active:scale-95">
            {remaining === seconds ? "시작" : "계속"}
          </button>
        ) : (
          <button type="button" onClick={pause} className="rounded-full bg-ink-800 px-3.5 py-1.5 text-xs font-bold text-white active:scale-95">
            일시정지
          </button>
        )}
        <button type="button" onClick={reset} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink-600 ring-1 ring-ink-200 active:scale-95">
          리셋
        </button>
      </div>
    </div>
  );
}
