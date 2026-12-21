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
  /** unlock: 로그인(매장 PIN 1회 + 닉네임 + 개인 비밀번호) / name: 닉네임·계정 변경 */
  mode: "unlock" | "name";
  onClose: () => void;
  onDone?: () => void;
}) {
  const { login, authorName, showToast, data, pinVerified } = useWiki();
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [forcePin, setForcePin] = useState(false);
  const pinRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError("");
    setPin("");
    setPassword("");
    setForcePin(false);
    setNickname(mode === "name" ? authorName || "" : authorName || "");
    const t = setTimeout(() => {
      if (!pinVerified || forcePin) pinRef.current?.focus();
      else if (mode === "name" || authorName) pwRef.current?.focus();
      else nameRef.current?.focus();
    }, 80);
    return () => clearTimeout(t);
  }, [open, mode, authorName, pinVerified, forcePin]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const name = nickname.trim();
    if (!name) {
      setError("닉네임을 입력해 주세요.");
      nameRef.current?.focus();
      return;
    }
    const needPin = !pinVerified || forcePin;
    if (needPin && !pin.trim()) {
      setError("매장 PIN을 입력해 주세요.");
      pinRef.current?.focus();
      return;
    }
    if (password.length < 4) {
      setError("개인 비밀번호는 4자 이상으로 입력해 주세요.");
      pwRef.current?.focus();
      return;
    }
    setLoading(true);
    setError("");
    const res = await login({ pin: needPin ? pin.trim() : undefined, nickname: name, password });
    setLoading(false);
    if (!res.ok) {
      if (res.pinRequired) {
        setForcePin(true);
        try {
          localStorage.removeItem("geto_store_pin_verified");
        } catch {
          /* ignore */
        }
      }
      setError(res.error || "로그인에 실패했어요.");
      setPassword("");
      pwRef.current?.focus();
      return;
    }
    showToast(`환영해요, ${res.authorName || name}님! 앞으로 기록은 '${res.authorName || name}' 이름으로 남아요 ✨`);
    onDone?.();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-ink-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"
        role="dialog"
        aria-modal="true"
        aria-label={mode === "name" ? "계정 변경" : "로그인"}
      >
        <form onSubmit={submit}>
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-3xl">🔐</div>
          <h2 className="text-center text-lg font-extrabold text-ink-900">
            {mode === "name" ? "닉네임 · 계정 변경" : "트레이너 로그인"}
          </h2>
          <p className="mt-1 text-center text-xs leading-relaxed text-ink-500">
            닉네임과 <b className="text-ink-700">개인 비밀번호</b>로 로그인해요. 처음 쓰는 닉네임이면 입력한 비밀번호로
            계정이 만들어져요.
          </p>

          {(!pinVerified || forcePin) && (
            <label className="mt-4 block">
              <span className="text-[11px] font-bold text-ink-500">매장 공용 PIN (이 기기에서 처음 1번만)</span>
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
                className="mt-1 w-full rounded-2xl border-2 border-ink-200 bg-ink-50 px-4 py-3 text-center text-lg font-bold tracking-[0.4em] text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
                aria-label="매장 공용 PIN"
              />
            </label>
          )}

          {pinVerified && !forcePin && (
            <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-center text-[11px] font-bold text-emerald-700">
              ✅ 이 기기는 매장 PIN 인증이 기억돼 있어요.
            </p>
          )}

          <label className="mt-3 block">
            <span className="text-[11px] font-bold text-ink-500">닉네임</span>
            <input
              ref={nameRef}
              type="text"
              maxLength={20}
              autoComplete="username"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                setError("");
              }}
              placeholder="닉네임 (예: 민수)"
              className="mt-1 w-full rounded-2xl border-2 border-ink-200 bg-ink-50 px-4 py-3 text-center text-base font-bold text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
              aria-label="닉네임"
            />
          </label>

          <label className="mt-3 block">
            <span className="text-[11px] font-bold text-ink-500">개인 비밀번호 (4자 이상)</span>
            <input
              ref={pwRef}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
              placeholder="개인 비밀번호"
              className="mt-1 w-full rounded-2xl border-2 border-ink-200 bg-ink-50 px-4 py-3 text-center text-base font-bold text-ink-900 outline-none transition focus:border-brand-400 focus:bg-white"
              aria-label="개인 비밀번호"
            />
          </label>
          <p className="mt-1.5 text-[10px] leading-relaxed text-ink-400">
            다른 알바생이 내 닉네임으로 몬스터볼을 쓰거나 기록을 바꾸지 못하도록 닉네임마다 개인 비밀번호를 확인해요.
          </p>

          {error && <p className="mt-2 text-center text-sm font-semibold text-rose-600">{error}</p>}
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={onClose} className="flex-1 rounded-2xl bg-ink-100 px-4 py-3 text-sm font-bold text-ink-600 active:scale-[0.98]">
              취소
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-[2] rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-60"
            >
              {loading ? "확인 중…" : mode === "name" ? "로그인 · 변경" : "로그인"}
            </button>
          </div>
          {data.mode === "local" && (
            <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-400">
              지금은 브라우저 저장 모드예요. 로그인 계정은 개발 서버 메모리에만 임시로 저장됩니다.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
