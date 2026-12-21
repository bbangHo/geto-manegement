import { NextRequest, NextResponse } from "next/server";
import {
  createDeviceToken,
  createSessionToken,
  DEVICE_COOKIE,
  DEVICE_MAX_AGE,
  hashPassword,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  verifyDeviceToken,
  verifyPassword,
  verifyPinServer,
} from "@/lib/auth";
import { getStaffAccount, setStaffPassword } from "@/lib/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
});

/**
 * 트레이너/알바생 로그인.
 * body: { pin?: string, nickname: string, password: string }
 *  - 이 기기에 매장 PIN 인증 쿠키(geto_device)가 없을 때만 pin 검증 (한 번 통과 후 생략)
 *  - 새 닉네임이거나 아직 개인 비밀번호가 없는 기존 닉네임이면 입력 비밀번호로 자동 등록
 *  - 이미 비밀번호가 있는 닉네임은 일치할 때만 성공
 */
export async function POST(req: NextRequest) {
  let body: { pin?: unknown; nickname?: unknown; password?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }

  const nickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 20) : "";
  const password = typeof body.password === "string" ? body.password : "";
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";

  if (!nickname) {
    return NextResponse.json({ ok: false, error: "닉네임을 입력해 주세요." }, { status: 400 });
  }
  if (/[\u0000-\u001f\u007f]/.test(nickname)) {
    return NextResponse.json({ ok: false, error: "닉네임에 사용할 수 없는 문자가 있어요." }, { status: 400 });
  }
  if (password.length < 4) {
    return NextResponse.json({ ok: false, error: "개인 비밀번호는 4자 이상으로 입력해 주세요." }, { status: 400 });
  }
  if (password.length > 100) {
    return NextResponse.json({ ok: false, error: "개인 비밀번호가 너무 길어요." }, { status: 400 });
  }

  const deviceVerified = verifyDeviceToken(req.cookies.get(DEVICE_COOKIE)?.value);
  if (!deviceVerified) {
    if (!pin) {
      return NextResponse.json({ ok: false, error: "매장 PIN을 입력해 주세요.", pinRequired: true }, { status: 400 });
    }
    const pinOk = await verifyPinServer(pin);
    if (!pinOk) {
      return NextResponse.json({ ok: false, error: "매장 PIN이 일치하지 않아요.", pinRequired: true }, { status: 401 });
    }
  }

  let account;
  try {
    account = await getStaffAccount(nickname);
  } catch (err) {
    console.error("[api/auth/verify-pin] account read failed:", err);
    return NextResponse.json({ ok: false, error: "로그인 처리에 실패했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }

  let registeredNow = false;
  if (!account || !account.password_hash) {
    // 새 닉네임이거나 아직 개인 비밀번호가 없는 기존 닉네임 → 입력한 비밀번호로 자동 등록
    try {
      await setStaffPassword(nickname, hashPassword(password));
      registeredNow = true;
    } catch (err) {
      console.error("[api/auth/verify-pin] account register failed:", err);
      return NextResponse.json({ ok: false, error: "계정 등록에 실패했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
    }
  } else if (!verifyPassword(password, account.password_hash)) {
    return NextResponse.json({ ok: false, error: "비밀번호가 맞지 않아요" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true, authorName: nickname, pinVerified: true, newAccount: registeredNow });
  res.cookies.set(SESSION_COOKIE, createSessionToken(nickname), cookieOptions(SESSION_MAX_AGE));
  if (!deviceVerified) {
    res.cookies.set(DEVICE_COOKIE, createDeviceToken(), cookieOptions(DEVICE_MAX_AGE));
  }
  return res;
}
