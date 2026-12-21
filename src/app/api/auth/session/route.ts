import { NextRequest, NextResponse } from "next/server";
import { DEVICE_COOKIE, readSessionToken, SESSION_COOKIE, verifyDeviceToken } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = readSessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  const unlocked = Boolean(session && session.name);
  const pinVerified = verifyDeviceToken(req.cookies.get(DEVICE_COOKIE)?.value);
  return NextResponse.json({
    unlocked,
    authorName: unlocked ? session!.name : "",
    pinVerified,
  });
}
