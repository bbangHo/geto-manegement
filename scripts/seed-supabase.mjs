#!/usr/bin/env node
/**
 * 시드 데이터(src/data/seed.json)를 Supabase Postgres에 업로드합니다.
 *
 * 사용법:
 *   1) .env.local 에 NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 *      SUPABASE_SERVICE_ROLE_KEY 를 설정
 *   2) Supabase SQL Editor 에서 supabase/schema.sql 실행
 *   3) npm run seed:supabase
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
const seed = JSON.parse(readFileSync(join(root, "src/data/seed.json"), "utf8"));
const now = new Date().toISOString();

const allMenus = [...seed.menus, ...seed.archive];
const menuRows = allMenus.map((m) => ({
  id: m.id,
  product_id: m.productId,
  name: m.name,
  category: m.category,
  price: m.price,
  status: m.status,
  archived: Boolean(m.archived),
  thumb: m.thumb,
  data: m,
  updated_at: m.updatedAt || now,
}));

const guidelineRows = seed.guidelines.map((g, i) => ({
  id: g.id,
  title: g.title,
  emoji: g.emoji,
  sort_order: g.sortOrder ?? i + 1,
  data: g,
  updated_at: g.updatedAt || now,
}));

async function upsertChunks(table, rows, size = 100) {
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size);
    const { error } = await supabase.from(table).upsert(chunk, { onConflict: "id" });
    if (error) throw new Error(`${table} upsert 실패: ${error.message}`);
  }
}

try {
  console.log(`menus ${menuRows.length}개 (활성 ${seed.menus.length} + 아카이브 ${seed.archive.length}) 업로드 중…`);
  await upsertChunks("menus", menuRows);
  console.log(`guidelines ${guidelineRows.length}개 업로드 중…`);
  await upsertChunks("guidelines", guidelineRows);

  // 업로드 확인
  const { count: menuCount, error: e1 } = await supabase.from("menus").select("id", { count: "exact", head: true });
  const { count: guideCount, error: e2 } = await supabase.from("guidelines").select("id", { count: "exact", head: true });
  if (e1 || e2) throw new Error((e1 || e2).message);
  console.log(`완료! menus=${menuCount}, guidelines=${guideCount}`);
  console.log("이제 Vercel 환경변수(NEXT_PUBLIC_*, SUPABASE_SERVICE_ROLE_KEY, WIKI_SESSION_SECRET)를 설정하고 배포하세요.");
} catch (err) {
  console.error(err.message || err);
  process.exit(1);
}
