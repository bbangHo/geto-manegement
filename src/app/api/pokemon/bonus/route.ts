import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { grantPokemonBonus } from "@/lib/pokemon-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pokemon/bonus  body: { kind: "recipe" | "other" }
 * 레시피 수정(recipe)/그 외 수정(other) 보너스 몬스터볼 +1 (KST 하루 각 1회).
 * 트레이너는 서버 세션에 서명된 닉네임만 사용한다.
 */
export async function POST(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session || !session.name) {
    return NextResponse.json(
      { ok: false, granted: false, balls: 0, error: "로그인이 필요해요. 닉네임과 개인 비밀번호로 로그인해 주세요." },
      { status: 401 },
    );
  }
  let body: { kind?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, granted: false, balls: 0, error: "잘못된 요청입니다." }, { status: 400 });
  }
  const kind = body.kind === "recipe" ? "recipe" : body.kind === "other" ? "other" : null;
  if (!kind) {
    return NextResponse.json({ ok: false, granted: false, balls: 0, error: "kind 는 recipe 또는 other 여야 해요." }, { status: 400 });
  }
  const result = await grantPokemonBonus(session.name, kind);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
