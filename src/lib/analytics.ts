// 📊 화면 분석기 — 클라이언트(추적기)·서버(API)·대시보드가 함께 쓰는 순수 헬퍼와 타입

export type AnalyticsRange = "1d" | "7d" | "30d" | "all";
export type AnalyticsEventType = "enter" | "leave";
export type DeviceType = "mobile" | "desktop";

/** 탭이 백그라운드에 오래 켜져 있어도 평균이 왜곡되지 않도록 체류시간 최대값을 30분으로 제한 */
export const MAX_DWELL_MS = 1_800_000;
export const MAX_PATH_LENGTH = 200;

/** 클라이언트 → 서버 POST /api/analytics 로 보내는 이벤트 본문 */
export interface PageEventInput {
  session_id: string;
  visitor_id: string;
  actor_name: string | null;
  device_type: DeviceType;
  event_type: AnalyticsEventType;
  path: string;
  from_path: string | null;
  duration_ms: number | null;
}

export interface AnalyticsSummary {
  totalViews: number;
  uniqueSessions: number;
  uniqueVisitors: number;
  avgDwellMs: number;
  totalDwellMs: number;
}

export interface AnalyticsPageRow {
  path: string;
  views: number;
  avgDwellMs: number;
  totalDwellMs: number;
  uniqueSessions: number;
}

export interface AnalyticsTransition {
  from: string;
  to: string;
  count: number;
}

export interface AnalyticsStep {
  path: string;
  enteredAt: string;
  durationMs: number;
}

export interface AnalyticsSession {
  sessionId: string;
  visitorId: string;
  actorName: string | null;
  deviceType: DeviceType;
  startedAt: string;
  lastAt: string;
  totalDwellMs: number;
  steps: AnalyticsStep[];
}

export interface AnalyticsResponse {
  ok: true;
  range: AnalyticsRange;
  generatedAt: string;
  truncated: boolean;
  summary: AnalyticsSummary;
  pages: AnalyticsPageRow[];
  transitions: AnalyticsTransition[];
  sessions: AnalyticsSession[];
}

export interface AnalyticsErrorResponse {
  ok: false;
  error: string;
  note?: string;
}

/** 안내 문구 — 가이드 탭 id → 짧은 한국어 이름 */
export const GUIDE_TAB_LABELS: Record<string, string> = {
  priority: "업무 우선순위",
  caution: "주의사항",
  "night-close": "야간 마감",
  "prep-rice": "재료 준비 & 밥 짓기",
  "cup-guide": "음료 기준선 & 계량",
  "time-routine": "타임별 업무",
  machines: "기기 사용법",
  faq: "FAQ",
  "bowls-syrups": "그릇·시럽",
  "counter-program": "카운터",
  "portioning-guide": "냉동 소분 기준",
  "feature-requests": "기능 건의",
};

function toQueryString(search?: string | URLSearchParams | { toString(): string } | null): string {
  if (!search) return "";
  try {
    return String(search).replace(/^\?/, "");
  } catch {
    return "";
  }
}

/** 화면 분석 자체(/analytics)는 수집하지 않는다 */
export function isAnalyticsIgnoredPath(path: string | null | undefined): boolean {
  if (!path) return true;
  return path === "/analytics" || path.startsWith("/analytics/") || path.startsWith("/analytics?");
}

/**
 * 경로를 일관된 형태로 정규화한다.
 * - pathname + 의미 있는 쿼리 키만 유지: /guide → ?tab=..., /storage → ?zone=...
 * - 나머지 잡음 쿼리(utm 등)는 버린다.
 * - /analytics 는 null (추적 제외)
 */
export function normalizeAnalyticsPath(
  pathname: string | null | undefined,
  search?: string | URLSearchParams | { toString(): string } | null,
): string | null {
  if (typeof pathname !== "string" || !pathname) return null;
  let rawPath = pathname;
  let rawSearch = toQueryString(search);
  const qIndex = rawPath.indexOf("?");
  if (qIndex >= 0) {
    if (!rawSearch) rawSearch = rawPath.slice(qIndex + 1);
    rawPath = rawPath.slice(0, qIndex);
  }
  const hIndex = rawPath.indexOf("#");
  if (hIndex >= 0) rawPath = rawPath.slice(0, hIndex);
  if (!rawPath.startsWith("/")) return null;

  // 중복 슬래시 정리 + 루트 외 후행 슬래시 제거
  rawPath = rawPath.replace(/\/{2,}/g, "/");
  if (rawPath.length > 1) rawPath = rawPath.replace(/\/+$/, "") || "/";

  if (isAnalyticsIgnoredPath(rawPath)) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(rawSearch);
  } catch {
    params = new URLSearchParams();
  }

  let suffix = "";
  if (rawPath === "/guide") {
    const tab = params.get("tab");
    if (tab && /^[a-zA-Z0-9_-]{1,40}$/.test(tab)) {
      suffix = `?tab=${encodeURIComponent(tab)}`;
    }
  } else if (rawPath === "/storage") {
    const zone = params.get("zone");
    if (zone && zone.length <= 60) {
      suffix = `?zone=${encodeURIComponent(zone)}`;
    }
  }

  return (rawPath + suffix).slice(0, MAX_PATH_LENGTH);
}

/** 레시피 id→이름 맵 (배열/Record 어느 쪽이든 받아서 Map 으로) */
export type MenuNameLookup = Map<string, string> | Record<string, string> | null | undefined;

function lookupMenuName(id: string, menusMap?: MenuNameLookup): string | null {
  if (!menusMap) return null;
  if (menusMap instanceof Map) {
    const v = menusMap.get(id);
    return typeof v === "string" && v.trim() ? v.trim() : null;
  }
  const v = (menusMap as Record<string, string>)[id];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * 사람이 읽기 좋은 화면 이름.
 *  / → 홈, /menu → 레시피 목록, /recipe/24420 → 레시피 · 어묵우동,
 *  /storage → 재료 지도, /guide?tab=counter-program → 가이드 · 카운터,
 *  /contributors → 기여자, /pokemon → 포켓몬, /history → 편집 역사
 */
export function formatPageLabel(path: string | null | undefined, menusMap?: MenuNameLookup): string {
  if (!path) return "알 수 없는 화면";
  const qIndex = path.indexOf("?");
  const pathname = qIndex >= 0 ? path.slice(0, qIndex) : path;
  const params = new URLSearchParams(qIndex >= 0 ? path.slice(qIndex + 1) : "");

  if (pathname === "/") return "홈";
  if (pathname === "/menu") return "레시피 목록";
  if (pathname === "/storage") return "재료 지도";
  if (pathname === "/contributors") return "기여자";
  if (pathname === "/pokemon") return "포켓몬";
  if (pathname === "/history") return "편집 역사";
  if (pathname === "/analytics") return "화면 분석";

  if (pathname === "/guide") {
    const tab = params.get("tab");
    if (!tab) return "가이드";
    return `가이드 · ${GUIDE_TAB_LABELS[tab] ?? tab}`;
  }

  if (pathname.startsWith("/recipe/")) {
    const id = decodeURIComponent(pathname.slice("/recipe/".length).split("/")[0] || "");
    const name = lookupMenuName(id, menusMap);
    return name ? `레시피 · ${name}` : `레시피 #${id || "?"}`;
  }

  return pathname || path;
}

/** 체류시간 표시: 14초 / 1분 23초 / 1시간 5분 */
export function formatDwell(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return "0초";
  const totalSec = Math.round(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  if (m > 0) return s > 0 ? `${m}분 ${s}초` : `${m}분`;
  return `${s}초`;
}

/** 화면에 표시할 체류시간(0 이하도 0초) */
export function formatDwellShort(ms: number | null | undefined): string {
  return formatDwell(ms);
}

// ── 브라우저 저장소 헬퍼 ────────────────────────────────────────────────────
export const ANALYTICS_VISITOR_KEY = "geto:analytics:visitor_id";
export const ANALYTICS_SESSION_KEY = "geto:analytics:session_id";
export const ANALYTICS_LAST_PATH_KEY = "geto:analytics:last_path";

function randomId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    /* ignore */
  }
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** 브라우저별 익명 방문자 id (localStorage, 영구) */
export function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "v_ssr";
  try {
    const existing = window.localStorage.getItem(ANALYTICS_VISITOR_KEY);
    if (existing && existing.length >= 6 && existing.length <= 128) return existing;
    const next = randomId("v");
    window.localStorage.setItem(ANALYTICS_VISITOR_KEY, next);
    return next;
  } catch {
    return "v_nostorage";
  }
}

/** 탭 세션 id (sessionStorage — 탭마다 다르고 탭을 닫으면 사라짐) */
export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "s_ssr";
  try {
    const existing = window.sessionStorage.getItem(ANALYTICS_SESSION_KEY);
    if (existing && existing.length >= 6 && existing.length <= 128) return existing;
    const next = randomId("s");
    window.sessionStorage.setItem(ANALYTICS_SESSION_KEY, next);
    return next;
  } catch {
    return "s_nostorage";
  }
}

/** 기기 구분: 모바일 | 데스크톱 */
export function detectDeviceType(): DeviceType {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "mobile";
  try {
    const ua = navigator.userAgent || "";
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return "desktop";
    if (/Mobi|Android|iPhone|iPod|Windows Phone|IEMobile|Opera Mini/i.test(ua)) return "mobile";
    const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (coarse && window.innerWidth < 768) return "mobile";
    return "desktop";
  } catch {
    return "mobile";
  }
}

/** 0 .. MAX_DWELL_MS 로 정수 클램프 */
export function clampDwellMs(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_DWELL_MS, Math.round(n)));
}

/**
 * range 의 시작 시각(UTC Date). 한국 시간(KST) 자정 기준.
 *  - 1d: 오늘 00:00 KST
 *  - 7d: 오늘 포함 최근 7일
 *  - 30d: 오늘 포함 최근 30일
 *  - all: null (전체)
 */
export function analyticsRangeStart(range: AnalyticsRange, now: Date = new Date()): Date | null {
  if (range === "all") return null;
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const kstMidnightUtcMs = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - KST_OFFSET_MS;
  const days = range === "1d" ? 1 : range === "7d" ? 7 : 30;
  return new Date(kstMidnightUtcMs - (days - 1) * 24 * 60 * 60 * 1000);
}
