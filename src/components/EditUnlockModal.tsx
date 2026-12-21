"use client";

import { useEffect, useRef, useState } from "react";
import { useWiki } from "./WikiProvider";

export function EditUnlockModal({
  open,
  mode,
  onClose,
  onDone,
}: {
  open: boolean;
  /** unlock: PIN → (닉네임 없으면) 닉네임 / name: 닉네임만 변경 */
  mode: "unlock" | "name";
  onClose: () => void;
  onDone?: () => void;
}) {
  const { verifyPin, authorName, setAuthorName, showToast, data } = useWiki();
  const [step, setStep] = useState<"pin" | "name">("pin");
  const [pin, setPin] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError("");
    setPin("");
    setName(authorName || "");
    // 닉네임이 이미 저장돼 있어도 잠금 해제(PIN)는 매번 확인한다.
    setStep(mode === "name" ? "name" : "pin");
    const t = setTimeout(() => {
      if (mode === "name") nameRef.current?.focus();
      else pinRef.current?.focus();
    }, 80);
    return () => clearTimeout(t);
  }, [open, mode, authorName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!pin.trim()) {
      setError("PIN을 입력해 주세요.");
      return;
    }
    setLoading(true);
    setError("");
    const res = await verifyPin(pin);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || "PIN이 일치하지 않습니다.");
      setPin("");
      pinRef.current?.focus();
      return;
    }
    if (mode === "unlock" && !authorName) {
      setStep("name");
      setTimeout(() => nameRef.current?.focus(), 80);
      return;
    }
    if (mode === "unlock") showToast(`편집 잠금 해제! ${authorName}님으로 기록돼요. ✏️`);
    onDone?.();
    onClose();
  };

  const submitName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("닉네임을 입력해 주세요.");
      return;
    }
    if (trimmed.length > 20) {
      setError("닉네임은 20자 이하로 입력해 주세요.");
      return;
    }
    setAuthorName(trimmed);
    showToast(`환영해요, ${trimmed}님! 앞으로 편집은 '${trimmed}' 이름으로 기록돼요 ✨`);
    onDone?.();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-ink-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-sm rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl" role="dialog" aria-modal="true" aria-label="편집 잠금 해제">
        {step === "pin" ? (
          <form onSubmit={submitPin}>
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-3xl">🔐</div>
            <h2 className="text-center text-lg font-extrabold text-ink-900">편집 잠금 해제</h2>
            <p className="mt-1 text-center text-sm text-ink-500">매장 공용 PIN을 입력하면 위키를 편집할 수 있어요.</p>
            <input
              ref={pinRef}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/[^0-9]/g, "").slice(0, 8));
                setError("");
              }}
              placeholder="매장 공용 PIN"
              className="mt-5 w-full rounded-2xl border-2 border-ink-200 bg-ink-50 px-4 py-3.5 text-center text-xl font-bold tracking-[0.4em] text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
              aria-label="매장 공용 PIN"
            />
            {error && <p className="mt-2 text-center text-sm font-semibold text-rose-600">{error}</p>}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={onClose} className="flex-1 rounded-2xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]">
                취소
              </button>
              <button type="submit" disabled={loading} className="flex-[2] rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60">
                {loading ? "확인 중…" : "잠금 해제"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitName}>
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-3xl">✏️</div>
            <h2 className="text-center text-lg font-extrabold text-ink-900">{mode === "name" ? "닉네임 변경" : "어떤 닉네임으로 기록할까요?"}</h2>
            <p className="mt-1 text-center text-sm text-ink-500">
              이 이름은 레시피·가이드의 <b className="text-ink-700">기여자 칩</b>과 <b className="text-ink-700">🏆 명예의 전당</b>에 표시돼요. 한 번 입력하면 기억해 둘게요.
            </p>
            <input
              ref={nameRef}
              type="text"
              maxLength={20}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              placeholder="닉네임 (예: 민수)"
              className="mt-5 w-full rounded-2xl border-2 border-ink-200 bg-ink-50 px-4 py-3.5 text-center text-base font-bold text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
              aria-label="닉네임"
            />
            {error && <p className="mt-2 text-center text-sm font-semibold text-rose-600">{error}</p>}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (mode === "name") onClose();
                  else if (authorName) onClose();
                  else setStep("pin");
                }}
                className="flex-1 rounded-2xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]"
              >
                {mode === "name" || authorName ? "취소" : "이전"}
              </button>
              <button type="submit" className="flex-[2] rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98]">
                이 닉네임으로 시작
              </button>
            </div>
            {data.mode === "local" && (
              <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-400">
                지금은 브라우저 저장 모드예요. 편집 내용과 기여 기록은 이 기기에 저장됩니다.
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
