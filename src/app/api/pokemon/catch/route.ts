import { NextRequest, NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { catchPokemon } from "@/lib/pokemon-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pokemon/catch  body: { spawnId }
 * 트레이너는 요청 body 가 아니라 서버 세션 쿠키에 서명된 닉네임만 사용한다(사칭 방지).
 */
export async function POST(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session || !session.name) {
    return NextResponse.json(
      { ok: false, result: "unauthorized", error: "로그인이 필요해요. 닉네임과 개인 비밀번호로 로그인해 주세요." },
      { status: 401 },
    );
  }

  let body: { spawnId?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, result: "error", error: "잘못된 요청입니다." }, { status: 400 });
  }
  const spawnId = Number(body.spawnId);
  if (!Number.isFinite(spawnId) || spawnId <= 0) {
    return NextResponse.json({ ok: false, result: "not_found", error: "포켓몬을 찾을 수 없어요." }, { status: 400 });
  }

  const outcome = await catchPokemon({ spawnId, trainer: session.name });

  if (outcome.result === "caught" || outcome.result === "missed") {
    return NextResponse.json(outcome, { status: 200 });
  }
  if (outcome.result === "already_caught") {
    const who = outcome.caughtBy || "다른 알바생";
    return NextResponse.json(
      { ...outcome, error: `앗! 방금 ${who}님이 먼저 잡았어요!` },
      { status: 409 },
    );
  }
  if (outcome.result === "no_balls") {
    return NextResponse.json(
      { ...outcome, error: "몬스터볼이 없어요! 매일 3개가 충전되고, 레시피·수정 보너스로 하루 +2개까지 받을 수 있어요." },
      { status: 400 },
    );
  }
  if (outcome.result === "not_found") {
    return NextResponse.json({ ...outcome, error: "이미 사라진 포켓몬이에요." }, { status: 404 });
  }
  if (outcome.result === "unauthorized") {
    return NextResponse.json({ ...outcome, error: "로그인이 필요해요." }, { status: 401 });
  }
  return NextResponse.json({ ...outcome, error: outcome.error || "포획 처리에 실패했어요." }, { status: 500 });
}
