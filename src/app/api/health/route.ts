import { NextResponse } from "next/server";
import { getAnonClient, isSupabaseConfigured } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/**
 * GET /api/health — Supabase 무료 플랜 일시중지 방지용 초경량 keep-alive.
 * 매 호출마다 anon 클라이언트로 가장 가벼운 읽기 쿼리 1회만 실행한다.
 * page_events 등 분석 테이블에는 아무것도 기록하지 않는다.
 */
export async function GET() {
  const ts = new Date().toISOString();
  try {
    if (!isSupabaseConfigured()) {
      console.error("[api/health] Supabase environment variables are not configured.");
      return NextResponse.json({ ok: false, db: "error" }, { status: 500, headers: NO_STORE });
    }
    const sb = getAnonClient();
    const { error } = await sb.from("menus").select("id").limit(1);
    if (error) throw error;
    return NextResponse.json({ ok: true, db: "ok", ts }, { status: 200, headers: NO_STORE });
  } catch (err) {
    console.error("[api/health] db check failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, db: "error" }, { status: 500, headers: NO_STORE });
  }
}
