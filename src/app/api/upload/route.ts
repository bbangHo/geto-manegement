import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getAdminClient, hasServiceRoleKey, isSupabaseConfigured, MENU_IMAGES_BUCKET } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export async function POST(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ ok: false, error: "편집 잠금이 해제되지 않았습니다. PIN을 먼저 입력해 주세요." }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "local-mode" }, { status: 409 });
  }
  if (!hasServiceRoleKey()) {
    return NextResponse.json({ ok: false, error: "SUPABASE_SERVICE_ROLE_KEY가 설정되지 않았습니다." }, { status: 500 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "업로드 데이터를 읽지 못했습니다." }, { status: 400 });
  }
  const file = form.get("file");
  const folderRaw = String(form.get("folder") ?? "steps");
  const folder = folderRaw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "steps";

  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "파일이 없습니다." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "8MB 이하의 이미지만 업로드할 수 있습니다." }, { status: 413 });
  }
  const ext = ALLOWED[file.type];
  if (!ext) {
    return NextResponse.json({ ok: false, error: "JPG·PNG·WEBP·GIF·AVIF 이미지만 업로드할 수 있습니다." }, { status: 415 });
  }

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const name = `${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
    const path = `${folder}/${name}`;
    const sb = getAdminClient();
    const { error } = await sb.storage.from(MENU_IMAGES_BUCKET).upload(path, buf, {
      contentType: file.type,
      upsert: false,
      cacheControl: "31536000",
    });
    if (error) throw error;
    const { data } = sb.storage.from(MENU_IMAGES_BUCKET).getPublicUrl(path);
    return NextResponse.json({ ok: true, url: data.publicUrl, path });
  } catch (err) {
    console.error("[api/upload] error", err);
    const message = err instanceof Error ? err.message : "업로드에 실패했습니다.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
