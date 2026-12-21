import { NextResponse } from "next/server";
import { getPokemonCount } from "@/lib/pokemon-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/pokemon/count — 홈 허브·네비게이션의 "🌿 야생 N마리" 배지용 가벼운 조회 */
export async function GET() {
  try {
    const c = await getPokemonCount();
    return NextResponse.json({ ok: true, ...c, serverNow: Date.now() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/pokemon/count] error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, wildCount: 0, nextSpawnAt: null }, { status: 200 });
  }
}
