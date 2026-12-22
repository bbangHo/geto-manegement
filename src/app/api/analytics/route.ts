import { NextRequest, NextResponse } from "next/server";
import {
  analyticsRangeStart,
  clampDwellMs,
  MAX_DWELL_MS,
  MAX_PATH_LENGTH,
  type AnalyticsPageRow,
  type AnalyticsRange,
  type AnalyticsResponse,
  type AnalyticsSession,
  type AnalyticsStep,
  type AnalyticsSummary,
  type AnalyticsTransition,
} from "@/lib/analytics";
import { getAdminClient, hasServiceRoleKey, isSupabaseConfigured } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ROWS = 5000;
const MAX_SESSIONS = 25;
const MAX_TRANSITIONS = 10;
const MAX_SESSION_STEPS = 200;
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

type PageEventRow = {
  id: number | string;
  session_id: string;
  visitor_id: string;
  actor_name: string | null;
  device_type: string | null;
  event_type: string;
  path: string;
  from_path: string | null;
  duration_ms: number | null;
  created_at: string;
};

function jsonError(status: number, error: string, note?: string) {
  return NextResponse.json({ ok: false, error, ...(note ? { note } : {}) }, { status, headers: NO_STORE });
}

function isMissingTableError(error: unknown): boolean {
  const e = error as { code?: string; message?: string; details?: string } | null;
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  const text = `${e.message ?? ""} ${e.details ?? ""}`;
  return /page_events/i.test(text) && /(does not exist|schema cache|not find the table|could not find)/i.test(text);
}

function tableMissingResponse() {
  return jsonError(
    503,
    "analytics-table-missing",
    "page_events 테이블이 아직 없어요. Supabase SQL Editor에서 supabase/analytics.sql을 실행해 주세요.",
  );
}

function sanitizePath(value: unknown): { ok: true; path: string | null } | { ok: false } {
  if (value == null || value === "") return { ok: true, path: null };
  if (typeof value !== "string") return { ok: false };
  const p = value;
  if (!p.startsWith("/") || p.length > MAX_PATH_LENGTH) return { ok: false };
  // 공백·제어문자 금지 (경로는 인코딩된 ASCII 형태여야 한다)
  if (/[\u0000-\u0020\u007f]/.test(p)) return { ok: false };
  return { ok: true, path: p };
}

function parseRange(raw: string | null): AnalyticsRange {
  if (raw === "7d" || raw === "30d" || raw === "all") return raw;
  return "1d";
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonError(400, "invalid-body");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonError(400, "invalid-json");
  }

  // ── 엄격 검증 ─────────────────────────────────────────────────────────────
  const sessionId = typeof body.session_id === "string" ? body.session_id.trim().slice(0, 128) : "";
  const visitorId = typeof body.visitor_id === "string" ? body.visitor_id.trim().slice(0, 128) : "";
  if (!sessionId || !visitorId) return jsonError(400, "session_id and visitor_id are required");

  const eventType = body.event_type;
  if (eventType !== "enter" && eventType !== "leave") {
    return jsonError(400, "event_type must be 'enter' or 'leave'");
  }

  const pathCheck = sanitizePath(body.path);
  if (!pathCheck.ok || !pathCheck.path) {
    return jsonError(400, "path must start with '/' and be at most 200 characters");
  }
  const path = pathCheck.path;

  // 분석 화면(/analytics) 자체는 절대 저장하지 않는다
  if (path === "/analytics" || path.startsWith("/analytics/") || path.startsWith("/analytics?")) {
    return NextResponse.json({ ok: true, ignored: true }, { status: 200, headers: NO_STORE });
  }

  const fromCheck = sanitizePath(body.from_path);
  let fromPath: string | null = fromCheck.ok ? fromCheck.path : null;
  if (fromPath && (fromPath === "/analytics" || fromPath.startsWith("/analytics/") || fromPath.startsWith("/analytics?"))) {
    fromPath = null;
  }

  const actorName =
    typeof body.actor_name === "string" ? body.actor_name.trim().replace(/\s+/g, " ").slice(0, 40) || null : null;
  const deviceType = body.device_type === "desktop" ? "desktop" : "mobile";
  const durationMs = eventType === "leave" ? clampDwellMs(body.duration_ms) : null;
  if (durationMs != null && (durationMs < 0 || durationMs > MAX_DWELL_MS)) {
    return jsonError(400, "duration_ms out of range");
  }

  if (!isSupabaseConfigured()) {
    return jsonError(503, "analytics-unavailable", "Supabase가 연결되지 않아 방문 기록을 저장할 수 없어요.");
  }
  if (!hasServiceRoleKey()) {
    return jsonError(503, "analytics-unavailable", "서버 저장 키(SUPABASE_SERVICE_ROLE_KEY)가 설정되지 않았어요.");
  }

  try {
    const sb = getAdminClient();
    const { error } = await sb.from("page_events").insert({
      session_id: sessionId,
      visitor_id: visitorId,
      actor_name: actorName,
      device_type: deviceType,
      event_type: eventType,
      path,
      from_path: eventType === "enter" ? fromPath : null,
      duration_ms: durationMs,
    });
    if (error) {
      if (isMissingTableError(error)) return tableMissingResponse();
      console.error("[api/analytics] POST insert failed:", error.message);
      return jsonError(500, "insert-failed");
    }
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  } catch (err) {
    console.error("[api/analytics] POST error:", err instanceof Error ? err.message : err);
    return jsonError(503, "analytics-unavailable");
  }
}

type SessionAccumulator = {
  sessionId: string;
  visitorId: string;
  actorName: string | null;
  deviceType: "mobile" | "desktop";
  startedAt: string;
  lastAt: string;
  totalDwellMs: number;
  steps: AnalyticsStep[];
  lastStepByPath: Map<string, AnalyticsStep>;
};

type PageAccumulator = {
  path: string;
  views: number;
  totalDwellMs: number;
  leaveCount: number;
  sessions: Set<string>;
};

function aggregate(rows: PageEventRow[]): {
  summary: AnalyticsSummary;
  pages: AnalyticsPageRow[];
  transitions: AnalyticsTransition[];
  sessions: AnalyticsSession[];
} {
  const allSessions = new Set<string>();
  const allVisitors = new Set<string>();
  let totalViews = 0;
  let totalDwellMs = 0;
  let dwellEvents = 0;

  const pages = new Map<string, PageAccumulator>();
  const transitions = new Map<string, AnalyticsTransition>();
  const sessions = new Map<string, SessionAccumulator>();

  const pageFor = (path: string): PageAccumulator => {
    let p = pages.get(path);
    if (!p) {
      p = { path, views: 0, totalDwellMs: 0, leaveCount: 0, sessions: new Set() };
      pages.set(path, p);
    }
    return p;
  };

  for (const row of rows) {
    if (!row || typeof row.path !== "string") continue;
    const sessionId = String(row.session_id ?? "");
    if (!sessionId) continue;
    allSessions.add(sessionId);
    allVisitors.add(String(row.visitor_id ?? ""));

    let s = sessions.get(sessionId);
    if (!s) {
      s = {
        sessionId,
        visitorId: String(row.visitor_id ?? ""),
        actorName: null,
        deviceType: "mobile",
        startedAt: row.created_at,
        lastAt: row.created_at,
        totalDwellMs: 0,
        steps: [],
        lastStepByPath: new Map(),
      };
      sessions.set(sessionId, s);
    }
    // 가장 최근 행의 값으로 갱신 (행은 시간 오름차순)
    if (row.created_at) {
      if (!s.startedAt || row.created_at < s.startedAt) s.startedAt = row.created_at;
      if (!s.lastAt || row.created_at >= s.lastAt) s.lastAt = row.created_at;
    }
    if (row.visitor_id) s.visitorId = String(row.visitor_id);
    if (row.actor_name && String(row.actor_name).trim()) s.actorName = String(row.actor_name).trim().slice(0, 40);
    s.deviceType = row.device_type === "desktop" ? "desktop" : "mobile";

    const page = pageFor(row.path);

    if (row.event_type === "enter") {
      totalViews += 1;
      page.views += 1;
      page.sessions.add(sessionId);

      if (s.steps.length < MAX_SESSION_STEPS) {
        const step: AnalyticsStep = { path: row.path, enteredAt: row.created_at, durationMs: 0 };
        s.steps.push(step);
        s.lastStepByPath.set(row.path, step);
      }

      const from = row.from_path && row.from_path !== row.path ? row.from_path : null;
      if (from) {
        const key = `${from}\u0000${row.path}`;
        const t = transitions.get(key);
        if (t) t.count += 1;
        else transitions.set(key, { from, to: row.path, count: 1 });
      }
    } else if (row.event_type === "leave") {
      const dwell = clampDwellMs(row.duration_ms ?? 0);
      totalDwellMs += dwell;
      if (row.duration_ms != null) dwellEvents += 1;
      page.totalDwellMs += dwell;
      page.leaveCount += 1;
      s.totalDwellMs += dwell;
      const step = s.lastStepByPath.get(row.path);
      if (step) step.durationMs += dwell;
    }
  }

  const summary: AnalyticsSummary = {
    totalViews,
    uniqueSessions: allSessions.size,
    uniqueVisitors: allVisitors.size,
    avgDwellMs: dwellEvents > 0 ? Math.round(totalDwellMs / dwellEvents) : 0,
    totalDwellMs,
  };

  const pageRows: AnalyticsPageRow[] = Array.from(pages.values())
    .map((p) => ({
      path: p.path,
      views: p.views,
      avgDwellMs: p.leaveCount > 0 ? Math.round(p.totalDwellMs / p.leaveCount) : 0,
      totalDwellMs: p.totalDwellMs,
      uniqueSessions: p.sessions.size,
    }))
    .sort((a, b) => b.views - a.views || b.totalDwellMs - a.totalDwellMs || a.path.localeCompare(b.path));

  const transitionRows: AnalyticsTransition[] = Array.from(transitions.values())
    .sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.to.localeCompare(b.to))
    .slice(0, MAX_TRANSITIONS);

  const sessionRows: AnalyticsSession[] = Array.from(sessions.values())
    .filter((s) => s.steps.length > 0)
    .sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0))
    .slice(0, MAX_SESSIONS)
    .map((s) => ({
      sessionId: s.sessionId,
      visitorId: s.visitorId,
      actorName: s.actorName,
      deviceType: s.deviceType,
      startedAt: s.startedAt,
      lastAt: s.lastAt,
      totalDwellMs: s.totalDwellMs,
      steps: s.steps,
    }));

  return { summary, pages: pageRows, transitions: transitionRows, sessions: sessionRows };
}

export async function GET(req: NextRequest) {
  const range = parseRange(req.nextUrl.searchParams.get("range"));

  if (!isSupabaseConfigured()) {
    return jsonError(503, "analytics-unavailable", "Supabase가 연결되지 않아 분석 데이터를 불러올 수 없어요.");
  }
  if (!hasServiceRoleKey()) {
    return jsonError(503, "analytics-unavailable", "서버 저장 키(SUPABASE_SERVICE_ROLE_KEY)가 설정되지 않았어요.");
  }

  try {
    const sb = getAdminClient();
    const since = analyticsRangeStart(range);
    let query = sb
      .from("page_events")
      .select("id,session_id,visitor_id,actor_name,device_type,event_type,path,from_path,duration_ms,created_at")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_ROWS + 1);
    if (since) query = query.gte("created_at", since.toISOString());

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) return tableMissingResponse();
      console.error("[api/analytics] GET failed:", error.message);
      return jsonError(500, "fetch-failed");
    }

    const fetched = (data ?? []) as PageEventRow[];
    const truncated = fetched.length > MAX_ROWS;
    const recentDesc = truncated ? fetched.slice(0, MAX_ROWS) : fetched;
    // 집계는 시간 오름차순으로
    const chronological = recentDesc.slice().reverse();
    const result = aggregate(chronological);

    const response: AnalyticsResponse = {
      ok: true,
      range,
      generatedAt: new Date().toISOString(),
      truncated,
      summary: result.summary,
      pages: result.pages,
      transitions: result.transitions,
      sessions: result.sessions,
    };
    return NextResponse.json(response, { status: 200, headers: NO_STORE });
  } catch (err) {
    console.error("[api/analytics] GET error:", err instanceof Error ? err.message : err);
    return jsonError(503, "analytics-unavailable");
  }
}
