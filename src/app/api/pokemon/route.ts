import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { getPokemonSnapshot } from "@/lib/pokemon-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/pokemon — 야생 출몰·최근 포획·공용 도감·랭킹·내 지갑 (트레이너는 서명된 세션에서) */
export async function GET(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  const trainer = session?.name ? session.name : null;
  try {
    const snapshot = await getPokemonSnapshot({ trainer });
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/pokemon] GET error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, error: "포켓몬 도감을 불러오지 못했어요." }, { status: 500 });
  }
}
