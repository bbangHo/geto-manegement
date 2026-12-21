import { createHmac, timingSafeEqual } from "crypto";
import { getAnonClient, isSupabaseConfigured } from "./supabase";

export const SESSION_COOKIE = "geto_session";
const SESSION_HOURS = 12;

function secret(): string {
  return process.env.WIKI_SESSION_SECRET || `${process.env.STORE_EDIT_PIN || "7777"}::geto-session`;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export function createSessionToken(): string {
  const exp = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!safeEqual(sig, sign(payload))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as { exp?: number };
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch {
    return false;
  }
}

/**
 * 매장 공용 PIN 검증.
 * Supabase 가 설정되어 있으면 RPC verify_store_pin(p_pin) 을 먼저 시도하고,
 * 없거나 실패하면 서버 환경변수 STORE_EDIT_PIN(기본 7777)과 비교한다.
 */
export async function verifyPinServer(pin: string): Promise<boolean> {
  if (!pin || typeof pin !== "string") return false;
  if (isSupabaseConfigured()) {
    try {
      const sb = getAnonClient();
      const { data, error } = await sb.rpc("verify_store_pin", { p_pin: pin });
      if (!error && typeof data === "boolean") return data;
    } catch {
      // RPC 미설치/네트워크 오류 시 환경변수 비교로 폴백
    }
  }
  const expected = process.env.STORE_EDIT_PIN || "7777";
  return safeEqual(pin.trim(), expected);
}

export const SESSION_MAX_AGE = SESSION_HOURS * 60 * 60;
