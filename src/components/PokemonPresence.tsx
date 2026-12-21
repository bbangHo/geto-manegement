"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

interface PresenceValue {
  wildCount: number;
  nextSpawnAt: string | null;
  refresh: () => void;
}

const PresenceContext = createContext<PresenceValue>({ wildCount: 0, nextSpawnAt: null, refresh: () => undefined });

/** 홈 허브 카드·네비게이션의 "🌿 야생 N마리" 배지를 위해 현재 야생 마릿수를 가볍게 유지한다. */
export function PokemonPresenceProvider({ children }: { children: ReactNode }) {
  const [wildCount, setWildCount] = useState(0);
  const [nextSpawnAt, setNextSpawnAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/pokemon/count", { cache: "no-store", credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; wildCount?: number; nextSpawnAt?: string | null } | null;
      if (json && json.ok) {
        setWildCount(Math.max(0, Number(json.wildCount ?? 0)));
        setNextSpawnAt(json.nextSpawnAt ?? null);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") void load();
    };
    void load();
    const id = setInterval(tick, 25000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  return <PresenceContext.Provider value={{ wildCount, nextSpawnAt, refresh: load }}>{children}</PresenceContext.Provider>;
}

export function usePokemonPresence(): PresenceValue {
  return useContext(PresenceContext);
}
