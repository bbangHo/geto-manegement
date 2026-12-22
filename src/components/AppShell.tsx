"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OPEN_UNLOCK_EVENT } from "@/lib/ui";
import { Avatar } from "./Avatar";
import { EditUnlockModal } from "./EditUnlockModal";
import { usePokemonPresence } from "./PokemonPresence";
import { useWiki } from "./WikiProvider";

const TABS = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/menu", label: "레시피", icon: "📖" },
  { href: "/storage", label: "재료 지도", icon: "📍" },
  { href: "/guide", label: "가이드", icon: "📋" },
  { href: "/contributors", label: "기여자", icon: "🏆" },
  { href: "/pokemon", label: "포켓몬", icon: "🔴" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const { editUnlocked, authorName, lock, toast, hydrated, data } = useWiki();
  const { wildCount } = usePokemonPresence();
  const [modal, setModal] = useState<null | "unlock" | "name">(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const promptedNameRef = useRef(false);

  // 세션은 살아 있는데 닉네임이 없는 경우(예: 저장소를 비운 뒤) 한 번만 닉네임을 물어본다.
  useEffect(() => {
    if (hydrated && editUnlocked && !authorName && !promptedNameRef.current) {
      promptedNameRef.current = true;
      setModal("name");
    }
  }, [hydrated, editUnlocked, authorName]);

  useEffect(() => {
    const open = () => setModal("unlock");
    window.addEventListener(OPEN_UNLOCK_EVENT, open);
    return () => window.removeEventListener(OPEN_UNLOCK_EVENT, open);
  }, []);

  useEffect(() => {
    setAccountOpen(false);
  }, [pathname]);

  const onEditClick = () => {
    if (editUnlocked) setAccountOpen((v) => !v);
    else setModal("unlock");
  };

  return (
    <div className="min-h-dvh bg-[#F6F6F9] text-ink-900">
      {/* 상단 헤더 */}
      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 sm:px-4">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-lg shadow-sm">
              🎮
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[15px] font-extrabold tracking-tight text-ink-900">게토 피시방 위키</span>
              <span className="hidden text-[10px] font-semibold text-ink-400 sm:block">알바 가이드 &amp; 레시피</span>
            </span>
          </Link>

          <nav className="mx-auto hidden items-center gap-1 md:flex">
            {TABS.map((t) => {
              const active = isActive(pathname, t.href);
              return (
                <Link
                  key={t.href}
                  href={t.href}
                  className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                    active ? "bg-brand-50 text-brand-700" : "text-ink-500 hover:bg-ink-50 hover:text-ink-800"
                  }`}
                >
                  <span className="mr-1">{t.icon}</span>
                  {t.label}
                  {t.href === "/pokemon" && wildCount > 0 && (
                    <span className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 ring-1 ring-emerald-200">
                      🌿 야생 {wildCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            <Link
              href="/analytics"
              aria-label="화면 분석"
              title="화면 분석"
              className={`flex h-9 w-9 items-center justify-center rounded-full text-[15px] transition ${
                isActive(pathname, "/analytics") ? "bg-brand-50 text-brand-700" : "text-ink-500 hover:bg-ink-100"
              }`}
            >
              📊
            </Link>
            <Link
              href="/history"
              aria-label="편집 역사"
              title="편집 역사"
              className={`flex h-9 w-9 items-center justify-center rounded-full text-base transition ${
                isActive(pathname, "/history") ? "bg-brand-50 text-brand-700" : "text-ink-500 hover:bg-ink-100"
              }`}
            >
              🕘
            </Link>
            <div className="relative">
              <button
                type="button"
                onClick={onEditClick}
                className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition active:scale-95 ${
                  editUnlocked
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                    : "bg-ink-900 text-white hover:bg-ink-800"
                }`}
                aria-label={editUnlocked ? "편집 중 · 계정 메뉴" : "편집 잠금 해제"}
              >
                {editUnlocked ? (
                  <>
                    <Avatar name={authorName || "?"} size="xs" />
                    <span className="max-w-[86px] truncate">✏️ {authorName || "닉네임 설정"}</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden>🔒</span>
                    <span>편집</span>
                  </>
                )}
              </button>

              {editUnlocked && accountOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccountOpen(false)} />
                  <div className="absolute right-0 top-11 z-50 w-60 rounded-2xl border border-ink-100 bg-white p-3 shadow-xl">
                    <div className="flex items-center gap-2.5 rounded-xl bg-ink-50 p-2.5">
                      <Avatar name={authorName || "?"} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-ink-900">{authorName}</p>
                        <p className="text-[11px] font-semibold text-emerald-600">✏️ 편집 잠금 해제됨</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        setModal("name");
                      }}
                      className="mt-2 w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-ink-700 hover:bg-ink-50"
                    >
                      ✏️ 닉네임 변경
                    </button>
                    <Link
                      href="/contributors"
                      onClick={() => setAccountOpen(false)}
                      className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50"
                    >
                      🏆 기여자 명예의 전당
                    </Link>
                    <Link
                      href="/analytics"
                      onClick={() => setAccountOpen(false)}
                      className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-700 hover:bg-ink-50"
                    >
                      📊 화면 분석
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        void lock();
                      }}
                      className="mt-1 w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      🔒 편집 잠금
                    </button>
                    <p className="mt-1 px-3 pb-1 text-[10px] leading-relaxed text-ink-400">
                      {data.mode === "supabase" ? "Supabase 서버에 저장 중" : "브라우저(localStorage) 저장 모드"}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-3 pb-28 pt-3 sm:px-4 md:pb-16">{children}</main>

      {/* 모바일 하단 탭 바 */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-float backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
          {TABS.map((t) => {
            const active = isActive(pathname, t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={`relative flex flex-col items-center gap-0.5 whitespace-nowrap py-2.5 text-[10px] font-bold transition ${
                  active ? "text-brand-600" : "text-ink-400"
                }`}
              >
                {active && <span className="absolute top-0 h-0.5 w-7 rounded-full bg-brand-500" aria-hidden />}
                <span className={`relative text-xl leading-none transition ${active ? "scale-110" : ""}`} aria-hidden>
                  {t.icon}
                  {t.href === "/pokemon" && wildCount > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 rounded-full bg-emerald-500 px-1 text-[9px] font-extrabold leading-4 text-white">
                      {wildCount}
                    </span>
                  )}
                </span>
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <EditUnlockModal
        open={modal !== null}
        mode={modal === "name" ? "name" : "unlock"}
        onClose={() => setModal(null)}
      />

      {/* 토스트 */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`fixed bottom-20 left-1/2 z-[90] w-max max-w-[92vw] -translate-x-1/2 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-xl md:bottom-6 ${
            toast.tone === "error" ? "bg-rose-600" : toast.tone === "info" ? "bg-ink-800" : "bg-emerald-600"
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* hydration 표시용(비어있음) */}
      {!hydrated && <span className="sr-only">불러오는 중</span>}
    </div>
  );
}
