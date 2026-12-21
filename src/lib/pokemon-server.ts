import type { SupabaseClient } from "@supabase/supabase-js";
import {
  catchRateFor,
  POKEMON_TOTAL,
  pickRandomPokemon,
  rollShiny,
  type PokemonRarity,
} from "./pokemon-data";
import { getAdminClient, hasServiceRoleKey, isSupabaseConfigured } from "./supabase";

// ── 규칙 상수 ────────────────────────────────────────────────────────────────
export const MAX_WILD = 6;
export const SPAWN_MIN_MS = 20 * 60 * 1000; // 20분
export const SPAWN_MAX_MS = 45 * 60 * 1000; // 45분
export const DAILY_GRANT = 3;
export const MAX_BALLS = 30;
export const RECENT_FEED_LIMIT = 15;

export type BonusKind = "recipe" | "other";

// ── 공용 타입 ────────────────────────────────────────────────────────────────
export interface WildSpawn {
  id: number;
  pokemonId: number;
  rarity: PokemonRarity;
  shiny: boolean;
  catchRate: number;
  spawnedAt: string;
}

export interface CatchRecord {
  id: number;
  pokemonId: number;
  rarity: PokemonRarity;
  shiny: boolean;
  caughtBy: string;
  caughtAt: string;
}

export interface SpeciesRecord {
  pokemonId: number;
  firstBy: string;
  firstAt: string;
  lastBy: string;
  lastAt: string;
  count: number;
  shinyCount: number;
  catchers: string[];
}

export interface TrainerRecord {
  trainerName: string;
  total: number;
  unique: number;
  shiny: number;
  legendary: number;
  lastAt: string;
}

export interface WalletInfo {
  trainerName: string;
  balls: number;
  lastGrantDate: string | null;
  lastRecipeBonusDate: string | null;
  lastOtherBonusDate: string | null;
  dailyGrant: number;
  maxBalls: number;
}

export interface PokemonSnapshot {
  ok: true;
  mode: "supabase" | "local";
  serverNow: number;
  nextSpawnAt: string | null;
  wildCount: number;
  maxWild: number;
  wild: WildSpawn[];
  recentCatches: CatchRecord[];
  caught: SpeciesRecord[];
  ranking: TrainerRecord[];
  wallet: WalletInfo | null;
  totals: { caughtTotal: number; uniqueSpecies: number; trainers: number; wildCount: number };
}

export interface CatchOutcome {
  ok: boolean;
  result: "caught" | "missed" | "already_caught" | "no_balls" | "not_found" | "unauthorized" | "error";
  balls?: number;
  caughtBy?: string | null;
  pokemonId?: number;
  shiny?: boolean;
  catchRate?: number;
  error?: string;
}

export interface BonusOutcome {
  ok: boolean;
  granted: boolean;
  balls: number;
  kind?: BonusKind;
  error?: string;
}

type SpawnRow = {
  id: number | string;
  pokemon_id: number;
  rarity: PokemonRarity;
  shiny: boolean;
  catch_rate: number;
  status: "wild" | "caught";
  spawned_at: string;
  caught_by: string | null;
  caught_at: string | null;
};

type WalletRpcRow = {
  trainer_name?: string;
  balls?: number;
  last_grant_date?: string | null;
  last_recipe_bonus_date?: string | null;
  last_other_bonus_date?: string | null;
  daily_grant?: number;
  max_balls?: number;
};

function randomSpawnInterval(): number {
  return SPAWN_MIN_MS + Math.floor(Math.random() * (SPAWN_MAX_MS - SPAWN_MIN_MS + 1));
}

function buildNewSpawnRow() {
  const pokemon = pickRandomPokemon();
  const shiny = rollShiny();
  return {
    pokemon_id: pokemon.id,
    rarity: pokemon.rarity,
    shiny,
    catch_rate: catchRateFor(pokemon.rarity, shiny),
  };
}

function mapWallet(row: WalletRpcRow | null | undefined, trainer: string): WalletInfo | null {
  if (!row || row.balls === undefined) return null;
  return {
    trainerName: String(row.trainer_name ?? trainer),
    balls: Number(row.balls ?? 0),
    lastGrantDate: row.last_grant_date ?? null,
    lastRecipeBonusDate: row.last_recipe_bonus_date ?? null,
    lastOtherBonusDate: row.last_other_bonus_date ?? null,
    dailyGrant: Number(row.daily_grant ?? DAILY_GRANT),
    maxBalls: Number(row.max_balls ?? MAX_BALLS),
  };
}

function toWild(r: SpawnRow): WildSpawn {
  return {
    id: Number(r.id),
    pokemonId: Number(r.pokemon_id),
    rarity: r.rarity,
    shiny: Boolean(r.shiny),
    catchRate: Number(r.catch_rate),
    spawnedAt: String(r.spawned_at),
  };
}

function toCatch(r: SpawnRow): CatchRecord {
  return {
    id: Number(r.id),
    pokemonId: Number(r.pokemon_id),
    rarity: r.rarity,
    shiny: Boolean(r.shiny),
    caughtBy: String(r.caught_by ?? "???"),
    caughtAt: String(r.caught_at ?? r.spawned_at),
  };
}

/** 원시 행들을 UI용 스냅샷(최근 포획·공용 도감·트레이너 랭킹)으로 집계 */
function buildSnapshot(input: {
  mode: "supabase" | "local";
  wildRows: SpawnRow[];
  caughtRows: SpawnRow[];
  wallet: WalletInfo | null;
  nextSpawnAt: string | null;
}): PokemonSnapshot {
  const wild = input.wildRows
    .map(toWild)
    .sort((a, b) => new Date(b.spawnedAt).getTime() - new Date(a.spawnedAt).getTime());

  const caughtSorted = [...input.caughtRows]
    .map(toCatch)
    .sort((a, b) => new Date(b.caughtAt).getTime() - new Date(a.caughtAt).getTime());

  const recentCatches = caughtSorted.slice(0, RECENT_FEED_LIMIT);

  const species = new Map<number, SpeciesRecord>();
  const trainers = new Map<string, { total: number; ids: Set<number>; shiny: number; legendary: number; lastAt: string }>();

  for (const c of caughtSorted) {
    const cur = species.get(c.pokemonId);
    if (!cur) {
      species.set(c.pokemonId, {
        pokemonId: c.pokemonId,
        firstBy: c.caughtBy,
        firstAt: c.caughtAt,
        lastBy: c.caughtBy,
        lastAt: c.caughtAt,
        count: 1,
        shinyCount: c.shiny ? 1 : 0,
        catchers: [c.caughtBy],
      });
    } else {
      cur.count += 1;
      if (c.shiny) cur.shinyCount += 1;
      if (new Date(c.caughtAt).getTime() < new Date(cur.firstAt).getTime()) {
        cur.firstBy = c.caughtBy;
        cur.firstAt = c.caughtAt;
      }
      if (!cur.catchers.includes(c.caughtBy)) cur.catchers.push(c.caughtBy);
    }

    const t = trainers.get(c.caughtBy) ?? { total: 0, ids: new Set<number>(), shiny: 0, legendary: 0, lastAt: c.caughtAt };
    t.total += 1;
    t.ids.add(c.pokemonId);
    if (c.shiny) t.shiny += 1;
    if (c.rarity === "legendary") t.legendary += 1;
    if (new Date(c.caughtAt).getTime() > new Date(t.lastAt).getTime()) t.lastAt = c.caughtAt;
    trainers.set(c.caughtBy, t);
  }

  const ranking: TrainerRecord[] = [...trainers.entries()]
    .map(([trainerName, t]) => ({
      trainerName,
      total: t.total,
      unique: t.ids.size,
      shiny: t.shiny,
      legendary: t.legendary,
      lastAt: t.lastAt,
    }))
    .sort((a, b) => b.total - a.total || b.unique - a.unique || a.trainerName.localeCompare(b.trainerName));

  return {
    ok: true,
    mode: input.mode,
    serverNow: Date.now(),
    nextSpawnAt: input.nextSpawnAt,
    wildCount: wild.length,
    maxWild: MAX_WILD,
    wild,
    recentCatches,
    caught: [...species.values()],
    ranking,
    wallet: input.wallet,
    totals: {
      caughtTotal: caughtSorted.length,
      uniqueSpecies: species.size,
      trainers: ranking.length,
      wildCount: wild.length,
    },
  };
}

// ── Supabase 백엔드 ──────────────────────────────────────────────────────────

async function ensureSpawnsSupabase(sb: SupabaseClient): Promise<{ nextSpawnAt: string | null }> {
  const nowIso = new Date().toISOString();
  await sb
    .from("pokemon_state")
    .upsert({ key: "spawn", next_spawn_at: nowIso, updated_at: nowIso }, { onConflict: "key", ignoreDuplicates: true });

  const [stateRes, countRes] = await Promise.all([
    sb.from("pokemon_state").select("next_spawn_at").eq("key", "spawn").maybeSingle(),
    sb.from("pokemon_spawns").select("id", { count: "exact", head: true }).eq("status", "wild"),
  ]);
  let nextSpawnAt = (stateRes.data as { next_spawn_at?: string } | null)?.next_spawn_at ?? nowIso;
  const wildCount = countRes.count ?? 0;
  const due = new Date(nextSpawnAt).getTime() <= Date.now();

  if (wildCount < MAX_WILD && due) {
    const nextAt = new Date(Date.now() + randomSpawnInterval()).toISOString();
    // 조건부 업데이트로 한 요청만 스폰 틱을 가져간다 (동시 요청 중복 스폰 방지)
    const { data: claimed, error: claimErr } = await sb
      .from("pokemon_state")
      .update({ next_spawn_at: nextAt, updated_at: nowIso })
      .eq("key", "spawn")
      .lte("next_spawn_at", nowIso)
      .select("key");
    if (claimErr) console.error("[pokemon] claim spawn tick failed:", claimErr.message);

    if (!claimErr && Array.isArray(claimed) && claimed.length > 0) {
      // 비어 있으면 2마리, 아니면 1마리 (최대 6마리 슬롯 제한)
      const countToSpawn = Math.min(wildCount === 0 ? 2 : 1, MAX_WILD - wildCount);
      const rows = Array.from({ length: countToSpawn }, () => buildNewSpawnRow());
      const { error: insErr } = await sb.from("pokemon_spawns").insert(rows);
      if (insErr) {
        console.error("[pokemon] spawn insert failed:", insErr.message);
      } else {
        nextSpawnAt = nextAt;
      }
    } else {
      const { data: fresh } = await sb.from("pokemon_state").select("next_spawn_at").eq("key", "spawn").maybeSingle();
      const n = (fresh as { next_spawn_at?: string } | null)?.next_spawn_at;
      if (n) nextSpawnAt = n;
    }
  }
  return { nextSpawnAt };
}

async function getSupabaseAdmin(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured() || !hasServiceRoleKey()) return null;
  return getAdminClient();
}

async function snapshotSupabase(sb: SupabaseClient, trainer: string | null): Promise<PokemonSnapshot> {
  const { nextSpawnAt } = await ensureSpawnsSupabase(sb);

  const [wildRes, caughtRes] = await Promise.all([
    sb.from("pokemon_spawns").select("*").eq("status", "wild").order("spawned_at", { ascending: false }),
    sb
      .from("pokemon_spawns")
      .select("*")
      .eq("status", "caught")
      .order("caught_at", { ascending: false })
      .limit(5000),
  ]);
  if (wildRes.error) throw wildRes.error;
  if (caughtRes.error) throw caughtRes.error;

  let wallet: WalletInfo | null = null;
  if (trainer) {
    const { data: w, error: wErr } = await sb.rpc("pokemon_wallet_get", { p_trainer: trainer });
    if (wErr) throw wErr;
    wallet = mapWallet(w as WalletRpcRow, trainer);
  }

  return buildSnapshot({
    mode: "supabase",
    wildRows: (wildRes.data ?? []) as SpawnRow[],
    caughtRows: (caughtRes.data ?? []) as SpawnRow[],
    wallet,
    nextSpawnAt,
  });
}

async function catchSupabase(sb: SupabaseClient, spawnId: number, trainer: string): Promise<CatchOutcome> {
  const { data, error } = await sb.rpc("pokemon_catch", { p_spawn_id: spawnId, p_trainer: trainer });
  if (error) {
    console.error("[pokemon] pokemon_catch rpc error:", error.message);
    return { ok: false, result: "error", error: "포획 처리에 실패했어요. 잠시 후 다시 시도해 주세요." };
  }
  const r = (data ?? {}) as {
    ok?: boolean;
    result?: CatchOutcome["result"];
    balls?: number;
    caught_by?: string | null;
    pokemon_id?: number;
    shiny?: boolean;
    catch_rate?: number;
  };
  return {
    ok: Boolean(r.ok),
    result: r.result ?? "error",
    balls: r.balls,
    caughtBy: r.caught_by ?? null,
    pokemonId: r.pokemon_id,
    shiny: r.shiny,
    catchRate: r.catch_rate,
  };
}

// ── 로컬(미연결) 폴백 저장소 ─────────────────────────────────────────────────

type LocalWallet = {
  balls: number;
  lastGrantDate: string | null;
  lastRecipeBonusDate: string | null;
  lastOtherBonusDate: string | null;
};
type LocalSpawn = {
  id: number;
  pokemonId: number;
  rarity: PokemonRarity;
  shiny: boolean;
  catchRate: number;
  status: "wild" | "caught";
  spawnedAt: number;
  caughtBy: string | null;
  caughtAt: number | null;
};
type LocalState = {
  nextId: number;
  nextSpawnAt: number;
  wallets: Map<string, LocalWallet>;
  spawns: LocalSpawn[];
};

const g = globalThis as unknown as { __getoPokemonLocal?: LocalState };
function localState(): LocalState {
  if (!g.__getoPokemonLocal) {
    g.__getoPokemonLocal = { nextId: 1, nextSpawnAt: Date.now(), wallets: new Map(), spawns: [] };
  }
  return g.__getoPokemonLocal;
}

/** KST 하루 기준 날짜 문자열 (YYYY-MM-DD) */
function kstDate(ts = Date.now()): string {
  return new Date(ts + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function localEnsureWallet(state: LocalState, trainer: string): LocalWallet {
  const today = kstDate();
  let w = state.wallets.get(trainer);
  if (!w) {
    w = { balls: DAILY_GRANT, lastGrantDate: today, lastRecipeBonusDate: null, lastOtherBonusDate: null };
    state.wallets.set(trainer, w);
  } else if (!w.lastGrantDate || w.lastGrantDate < today) {
    if (w.lastGrantDate) {
      const days = Math.max(1, Math.round((Date.parse(today) - Date.parse(w.lastGrantDate)) / 86400000));
      const grant = DAILY_GRANT + Math.max(0, days - 1);
      w.balls = Math.min(MAX_BALLS, w.balls + grant);
    }
    w.lastGrantDate = today;
  }
  return w;
}

function localEnsureSpawns(state: LocalState): void {
  const now = Date.now();
  const wildCount = state.spawns.filter((s) => s.status === "wild").length;
  if (wildCount >= MAX_WILD || now < state.nextSpawnAt) return;
  const count = Math.min(wildCount === 0 ? 2 : 1, MAX_WILD - wildCount);
  for (let i = 0; i < count; i++) {
    const p = pickRandomPokemon();
    const shiny = rollShiny();
    state.spawns.push({
      id: state.nextId++,
      pokemonId: p.id,
      rarity: p.rarity,
      shiny,
      catchRate: catchRateFor(p.rarity, shiny),
      status: "wild",
      spawnedAt: now,
      caughtBy: null,
      caughtAt: null,
    });
  }
  state.nextSpawnAt = now + randomSpawnInterval();
}

function localRows(spawn: LocalSpawn): SpawnRow {
  return {
    id: spawn.id,
    pokemon_id: spawn.pokemonId,
    rarity: spawn.rarity,
    shiny: spawn.shiny,
    catch_rate: spawn.catchRate,
    status: spawn.status,
    spawned_at: new Date(spawn.spawnedAt).toISOString(),
    caught_by: spawn.caughtBy,
    caught_at: spawn.caughtAt ? new Date(spawn.caughtAt).toISOString() : null,
  };
}

function snapshotLocal(trainer: string | null): PokemonSnapshot {
  const state = localState();
  localEnsureSpawns(state);
  const wildRows = state.spawns.filter((s) => s.status === "wild").map(localRows);
  const caughtRows = state.spawns
    .filter((s) => s.status === "caught")
    .sort((a, b) => (b.caughtAt ?? 0) - (a.caughtAt ?? 0))
    .map(localRows);
  let wallet: WalletInfo | null = null;
  if (trainer) {
    const w = localEnsureWallet(state, trainer);
    wallet = {
      trainerName: trainer,
      balls: w.balls,
      lastGrantDate: w.lastGrantDate,
      lastRecipeBonusDate: w.lastRecipeBonusDate,
      lastOtherBonusDate: w.lastOtherBonusDate,
      dailyGrant: DAILY_GRANT,
      maxBalls: MAX_BALLS,
    };
  }
  return buildSnapshot({ mode: "local", wildRows, caughtRows, wallet, nextSpawnAt: new Date(state.nextSpawnAt).toISOString() });
}

function catchLocal(spawnId: number, trainer: string): CatchOutcome {
  const state = localState();
  const w = localEnsureWallet(state, trainer);
  const refund = () => {
    w.balls += 1;
  };
  if (w.balls <= 0) return { ok: false, result: "no_balls", balls: w.balls };
  w.balls -= 1;

  const spawn = state.spawns.find((s) => s.id === spawnId);
  if (!spawn) {
    refund();
    return { ok: false, result: "not_found", balls: w.balls };
  }
  if (spawn.status !== "wild") {
    refund();
    return {
      ok: false,
      result: "already_caught",
      caughtBy: spawn.caughtBy,
      balls: w.balls,
      pokemonId: spawn.pokemonId,
      shiny: spawn.shiny,
    };
  }
  const roll = Math.floor(Math.random() * 100);
  if (roll >= spawn.catchRate) {
    return { ok: true, result: "missed", balls: w.balls, pokemonId: spawn.pokemonId, shiny: spawn.shiny, catchRate: spawn.catchRate };
  }
  spawn.status = "caught";
  spawn.caughtBy = trainer;
  spawn.caughtAt = Date.now();
  return { ok: true, result: "caught", balls: w.balls, pokemonId: spawn.pokemonId, shiny: spawn.shiny, catchRate: spawn.catchRate };
}

function grantBonusLocal(trainer: string, kind: BonusKind): BonusOutcome {
  const state = localState();
  const w = localEnsureWallet(state, trainer);
  const today = kstDate();
  let granted = false;
  if (kind === "recipe") {
    if (!w.lastRecipeBonusDate || w.lastRecipeBonusDate < today) {
      w.balls += 1;
      w.lastRecipeBonusDate = today;
      granted = true;
    }
  } else if (!w.lastOtherBonusDate || w.lastOtherBonusDate < today) {
    w.balls += 1;
    w.lastOtherBonusDate = today;
    granted = true;
  }
  return { ok: true, granted, balls: w.balls, kind };
}

// ── 공개 API (라우트에서 호출) ──────────────────────────────────────────────

export async function getPokemonSnapshot(opts: { trainer: string | null }): Promise<PokemonSnapshot> {
  const trainer = opts.trainer?.trim().slice(0, 20) || null;
  const sb = await getSupabaseAdmin();
  if (sb) {
    try {
      return await snapshotSupabase(sb, trainer);
    } catch (err) {
      console.error("[pokemon] supabase snapshot failed, falling back to local:", err instanceof Error ? err.message : err);
    }
  }
  return snapshotLocal(trainer);
}

export async function getPokemonCount(): Promise<{ wildCount: number; nextSpawnAt: string | null; mode: "supabase" | "local" }> {
  const sb = await getSupabaseAdmin();
  if (sb) {
    try {
      const { nextSpawnAt } = await ensureSpawnsSupabase(sb);
      const { count, error } = await sb.from("pokemon_spawns").select("id", { count: "exact", head: true }).eq("status", "wild");
      if (error) throw error;
      return { wildCount: count ?? 0, nextSpawnAt, mode: "supabase" };
    } catch (err) {
      console.error("[pokemon] supabase count failed, falling back to local:", err instanceof Error ? err.message : err);
    }
  }
  const state = localState();
  localEnsureSpawns(state);
  return {
    wildCount: state.spawns.filter((s) => s.status === "wild").length,
    nextSpawnAt: new Date(state.nextSpawnAt).toISOString(),
    mode: "local",
  };
}

export async function catchPokemon(opts: { spawnId: number; trainer: string }): Promise<CatchOutcome> {
  const trainer = opts.trainer.trim().slice(0, 20);
  if (!trainer) return { ok: false, result: "unauthorized" };
  const sb = await getSupabaseAdmin();
  if (sb) {
    try {
      return await catchSupabase(sb, opts.spawnId, trainer);
    } catch (err) {
      console.error("[pokemon] catch failed:", err instanceof Error ? err.message : err);
      return { ok: false, result: "error", error: "포획 처리에 실패했어요. 잠시 후 다시 시도해 주세요." };
    }
  }
  return catchLocal(opts.spawnId, trainer);
}

/**
 * 수정 보너스 볼 지급. wiki/storage 저장 성공 시 서버에서 자동 호출되며,
 * 실패하더라도 원래 저장을 실패시키지 않도록 항상 결과 객체를 반환한다.
 */
export async function grantPokemonBonus(trainer: string, kind: BonusKind): Promise<BonusOutcome> {
  const name = trainer.trim().slice(0, 20);
  if (!name) return { ok: false, granted: false, balls: 0, error: "trainer_required" };
  const sb = await getSupabaseAdmin();
  if (sb) {
    try {
      const { data, error } = await sb.rpc("pokemon_grant_bonus", { p_trainer: name, p_kind: kind });
      if (error) throw error;
      const r = (data ?? {}) as { ok?: boolean; granted?: boolean; balls?: number };
      return { ok: Boolean(r.ok), granted: Boolean(r.granted), balls: Number(r.balls ?? 0), kind };
    } catch (err) {
      console.error("[pokemon] grant bonus failed:", err instanceof Error ? err.message : err);
      return { ok: false, granted: false, balls: 0, kind, error: "bonus_failed" };
    }
  }
  return grantBonusLocal(name, kind);
}
