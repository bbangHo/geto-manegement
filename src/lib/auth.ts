import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { getAnonClient, isSupabaseConfigured } from "./supabase";

export const SESSION_COOKIE = "geto_session";
/** 이 기기에서 매장 PIN을 한 번 통과했음을 기억하는 쿠키 (매장 PIN 입력 생략용) */
export const DEVICE_COOKIE = "geto_device";
const SESSION_HOURS = 12;
const DEVICE_DAYS = 365;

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

function signToken(data: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readToken(token: string | undefined | null): Record<string, unknown> | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!safeEqual(sig, sign(payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as Record<string, unknown>;
    if (typeof data.exp !== "number" || data.exp <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export interface SessionInfo {
  name: string;
  exp: number;
}

/** 로그인한 닉네임을 세션 토큰에 서명해 바인딩한다. */
export function createSessionToken(authorName: string): string {
  const exp = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  return signToken({ exp, name: String(authorName ?? "").trim() });
}

export function readSessionToken(token: string | undefined | null): SessionInfo | null {
  const data = readToken(token);
  if (!data) return null;
  const name = typeof data.name === "string" ? data.name.trim() : "";
  return { name, exp: Number(data.exp) };
}

export function verifySessionToken(token: string | undefined | null): boolean {
  return readToken(token) !== null;
}

/** 매장 PIN을 한 번 통과한 기기임을 서명해 기억한다 (1년). */
export function createDeviceToken(): string {
  const exp = Date.now() + DEVICE_DAYS * 24 * 60 * 60 * 1000;
  return signToken({ exp, device: true });
}

export function verifyDeviceToken(token: string | undefined | null): boolean {
  const data = readToken(token);
  return Boolean(data && data.device === true);
}

export const SESSION_MAX_AGE = SESSION_HOURS * 60 * 60;
export const DEVICE_MAX_AGE = DEVICE_DAYS * 24 * 60 * 60;

// ── 개인 비밀번호 해시 (scrypt + 무작위 salt) ───────────────────────────────
const SCRYPT_KEYLEN = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = scryptSync(password, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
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
