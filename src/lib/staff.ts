import { getAdminClient, hasServiceRoleKey, isSupabaseConfigured } from "./supabase";

export type StaffAccount = {
  nickname: string;
  password_hash: string;
};

/**
 * staff_accounts 저장소.
 * - Supabase 연결 시: service_role 서버 클라이언트로만 접근 (RLS 로 anon 차단)
 * - 미연결(로컬 개발) 시: 서버 메모리(globalThis) 맵으로 폴백
 */
const g = globalThis as unknown as { __getoStaffLocal?: Map<string, string> };
function localAccounts(): Map<string, string> {
  if (!g.__getoStaffLocal) g.__getoStaffLocal = new Map<string, string>();
  return g.__getoStaffLocal;
}

export async function getStaffAccount(nickname: string): Promise<StaffAccount | null> {
  const key = nickname.trim();
  if (isSupabaseConfigured() && hasServiceRoleKey()) {
    const sb = getAdminClient();
    const { data, error } = await sb
      .from("staff_accounts")
      .select("nickname,password_hash")
      .eq("nickname", key)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as { nickname?: string; password_hash?: string | null };
    return { nickname: String(row.nickname ?? key), password_hash: String(row.password_hash ?? "") };
  }
  const hash = localAccounts().get(key);
  return hash === undefined ? null : { nickname: key, password_hash: hash };
}

export async function setStaffPassword(nickname: string, passwordHash: string): Promise<void> {
  const key = nickname.trim();
  if (isSupabaseConfigured() && hasServiceRoleKey()) {
    const sb = getAdminClient();
    const now = new Date().toISOString();
    const { error } = await sb.from("staff_accounts").upsert(
      { nickname: key, password_hash: passwordHash, created_at: now, updated_at: now },
      { onConflict: "nickname" },
    );
    if (error) throw error;
    return;
  }
  localAccounts().set(key, passwordHash);
}
