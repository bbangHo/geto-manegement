"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { useWiki } from "@/components/WikiProvider";
import {
  ANALYTICS_LAST_PATH_KEY,
  clampDwellMs,
  detectDeviceType,
  getOrCreateSessionId,
  getOrCreateVisitorId,
  normalizeAnalyticsPath,
  type DeviceType,
  type PageEventInput,
} from "@/lib/analytics";

type ActiveView = {
  path: string;
  fromPath: string | null;
  /** 화면이 보이는 동안 누적된 체류시간(ms) */
  accumulatedMs: number;
  /** 현재 보이기 시작한 시각 (숨김이면 null) */
  visibleSince: number | null;
  /** enter 이벤트를 이미 보냈는지 */
  enteredSent: boolean;
  /** leave 이벤트를 이미 보냈는지 (같은 화면 인스턴스 중복 전송 방지) */
  closed: boolean;
  deviceType: DeviceType;
};

type TrackerContext = {
  sessionId: string;
  visitorId: string;
  actorName: string | null;
};

function sendEvent(payload: PageEventInput, useBeacon: boolean) {
  const body = JSON.stringify(payload);
  // leave 는 페이지가 사라지는 중에도 확실히 전달되도록 sendBeacon 우선
  if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/analytics", blob)) return;
    } catch {
      /* sendBeacon 실패 시 fetch keepalive 로 폴백 */
    }
  }
  try {
    void fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  } catch {
    /* 분석 실패가 사용자 화면을 막지 않는다 */
  }
}

function emitEnter(view: ActiveView, ctx: TrackerContext) {
  if (view.closed || view.enteredSent) return;
  if (!ctx.sessionId || !ctx.visitorId) return;
  view.enteredSent = true;
  sendEvent(
    {
      session_id: ctx.sessionId,
      visitor_id: ctx.visitorId,
      actor_name: ctx.actorName,
      device_type: view.deviceType,
      event_type: "enter",
      path: view.path,
      from_path: view.fromPath,
      duration_ms: null,
    },
    false,
  );
}

function flushLeave(view: ActiveView, ctx: TrackerContext, useBeacon = true) {
  if (view.closed) return;
  let active = view.accumulatedMs;
  if (view.visibleSince != null) {
    active += Date.now() - view.visibleSince;
    view.visibleSince = null;
  }
  view.accumulatedMs = 0;
  view.closed = true;
  // enter 없이(보이기 전에) 닫힌 화면은 쌍이 없으므로 leave 도 보내지 않는다
  if (!view.enteredSent) return;
  if (!ctx.sessionId || !ctx.visitorId) return;
  sendEvent(
    {
      session_id: ctx.sessionId,
      visitor_id: ctx.visitorId,
      actor_name: ctx.actorName,
      device_type: view.deviceType,
      event_type: "leave",
      path: view.path,
      from_path: null,
      duration_ms: clampDwellMs(active),
    },
    useBeacon,
  );
}

function TrackerInner() {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const search = searchParams ? searchParams.toString() : "";
  // pathname + 의미 있는 쿼리만 남긴 정규화 경로 (추적 제외 화면이면 null)
  const path = useMemo(() => normalizeAnalyticsPath(pathname, search), [pathname, search]);

  // 작성자 닉네임은 읽기 전용으로만 참조한다. 실제로 편집 잠금이 풀린(로그인된) 경우에만 기록하고,
  // 잠금 상태에서 남아 있는 옛 localStorage 닉네임은 익명으로 취급한다.
  const { authorName, editUnlocked } = useWiki();

  const actorRef = useRef<string | null>(null);
  const viewRef = useRef<ActiveView | null>(null);
  const currentPathRef = useRef<string | null>(path);
  const idsRef = useRef<{ sessionId: string; visitorId: string } | null>(null);
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    actorRef.current = editUnlocked && authorName ? authorName.trim().slice(0, 40) || null : null;
  }, [authorName, editUnlocked]);

  const getCtx = (): TrackerContext => ({
    sessionId: idsRef.current?.sessionId ?? "",
    visitorId: idsRef.current?.visitorId ?? "",
    actorName: actorRef.current,
  });

  const ensureIds = () => {
    if (idsRef.current || typeof window === "undefined") return;
    idsRef.current = { sessionId: getOrCreateSessionId(), visitorId: getOrCreateVisitorId() };
    try {
      lastPathRef.current = window.sessionStorage.getItem(ANALYTICS_LAST_PATH_KEY);
    } catch {
      lastPathRef.current = null;
    }
  };

  const openView = (nextPath: string, fromPath: string | null) => {
    if (typeof document === "undefined") return;
    const now = Date.now();
    const visible = document.visibilityState === "visible";
    const view: ActiveView = {
      path: nextPath,
      fromPath,
      accumulatedMs: 0,
      visibleSince: visible ? now : null,
      enteredSent: false,
      closed: false,
      deviceType: detectDeviceType(),
    };
    viewRef.current = view;
    if (visible) emitEnter(view, getCtx());
  };

  const closeView = (useBeacon = true) => {
    const view = viewRef.current;
    if (!view) return;
    flushLeave(view, getCtx(), useBeacon);
    viewRef.current = null;
  };

  // ── 화면 이동 추적: 이전 화면 leave → 새 화면 enter ─────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    ensureIds();
    currentPathRef.current = path;

    const current = viewRef.current;
    // 같은 화면(StrictMode 재실행·재렌더 포함)은 중복 진입/이탈 금지
    if (current && current.path === path) return;

    if (current) closeView(true);
    if (!path) return; // /analytics 등 추적 제외 화면

    const prev = lastPathRef.current;
    const fromPath = prev && prev !== path ? prev : null;
    lastPathRef.current = path;
    try {
      window.sessionStorage.setItem(ANALYTICS_LAST_PATH_KEY, path);
    } catch {
      /* ignore */
    }
    openView(path, fromPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  // ── 탭 숨김/복귀·페이지 떠남 처리 ─────────────────────────────────────────
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        // 숨겨지면 지금까지의 "보인 시간" 만큼 leave flush 후 누적 일시정지
        closeView(true);
        return;
      }
      if (document.visibilityState === "visible") {
        ensureIds();
        const current = viewRef.current;
        if (current) {
          // 숨겨진 상태에서 열린 화면: 이제 보이므로 enter 전송 + 누적 시작
          if (!current.enteredSent) emitEnter(current, getCtx());
          if (current.visibleSince == null) current.visibleSince = Date.now();
          return;
        }
        // 숨김으로 닫혔던 같은 화면으로 복귀 (화면 이동이 아니므로 from_path 없음)
        const p = currentPathRef.current;
        if (p) openView(p, null);
      }
    };

    const onPageHide = () => {
      closeView(true);
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const p = currentPathRef.current;
      if (p && !viewRef.current) openView(p, null);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

/** 화면 분석 추적기 — UI 없이 page_events 로 enter/leave 를 기록한다. */
export function AnalyticsTracker() {
  return (
    <Suspense fallback={null}>
      <TrackerInner />
    </Suspense>
  );
}
