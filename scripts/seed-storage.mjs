#!/usr/bin/env node
/**
 * 냉장고 지도 초기 시드(src/data/storage-seed.json)를 Supabase에 업로드합니다.
 * - 기존에 이미 있는 구역/핀(id 충돌)은 덮어쓰지 않습니다(사용자가 옮긴 위치 보존).
 * 사용법:
 *   1) Supabase SQL Editor 에서 supabase/storage.sql 실행 (테이블 생성)
 *   2) npm run seed:storage
 */
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

loadEnvFile(join(root, ".env.local"));
loadEnvFile(join(root, ".env"));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL 과 SUPABASE_SERVICE_ROLE_KEY 가 필요합니다. (.env.local)");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
const seed = JSON.parse(readFileSync(join(root, "src/data/storage-seed.json"), "utf8"));
const now = new Date().toISOString();

const zoneRows = seed.zones.map((z, i) => ({
  id: z.id,
  name: z.name,
  description: z.description ?? null,
  image_url: z.imageUrl,
  sort_order: z.sortOrder ?? i + 1,
  created_at: z.createdAt ?? z.updatedAt ?? now,
  updated_at: z.updatedAt ?? now,
}));

const pinRows = seed.pins.map((p) => ({
  id: p.id,
  zone_id: p.zoneId,
  label: p.label,
  memo: p.memo ?? null,
  x: p.x,
  y: p.y,
  color: p.color ?? "orange",
  created_by: p.createdBy ?? p.updatedBy ?? "매장 기본 매뉴얼",
  updated_by: p.updatedBy ?? "매장 기본 매뉴얼",
  created_at: p.createdAt ?? p.updatedAt ?? now,
  updated_at: p.updatedAt ?? now,
}));

try {
  // onConflict + ignoreDuplicates → 이미 편집된 핀/구역은 그대로 둔다.
  const { error: zErr } = await supabase
    .from("storage_zones")
    .upsert(zoneRows, { onConflict: "id", ignoreDuplicates: true });
  if (zErr) throw new Error(`storage_zones upsert 실패: ${zErr.message}`);

  const { error: pErr } = await supabase
    .from("storage_pins")
    .upsert(pinRows, { onConflict: "id", ignoreDuplicates: true });
  if (pErr) throw new Error(`storage_pins upsert 실패: ${pErr.message}`);

  const { count: zc, error: e1 } = await supabase.from("storage_zones").select("id", { count: "exact", head: true });
  const { count: pc, error: e2 } = await supabase.from("storage_pins").select("id", { count: "exact", head: true });
  if (e1 || e2) throw new Error((e1 || e2).message);
  console.log(`완료! storage_zones=${zc}, storage_pins=${pc}`);
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
