"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePokemonPresence } from "@/components/PokemonPresence";
import { Avatar } from "@/components/Avatar";
import { useWiki } from "@/components/WikiProvider";
import { relativeTime, fullTime } from "@/lib/format";
import {
  POKEMON_LIST,
  POKEMON_TOTAL,
  RARITY_META,
  getPokemon,
  spriteUrl,
  type PokemonRarity,
} from "@/lib/pokemon-data";
import { requestUnlock } from "@/lib/ui";

type Rarity = PokemonRarity;

interface WildItem {
  id: number;
  pokemonId: number;
  rarity: Rarity;
  shiny: boolean;
  catchRate: number;
  spawnedAt: string;
}

interface CatchItem {
  id: number;
  pokemonId: number;
  rarity: Rarity;
  shiny: boolean;
  caughtBy: string;
  caughtAt: string;
}

interface SpeciesItem {
  pokemonId: number;
  firstBy: string;
  firstAt: string;
  lastBy: string;
  lastAt: string;
  count: number;
  shinyCount: number;
  catchers: string[];
}

interface TrainerItem {
  trainerName: string;
  total: number;
  unique: number;
  shiny: number;
  legendary: number;
  lastAt: string;
}

interface WalletInfo {
  trainerName: string;
  balls: number;
  lastGrantDate: string | null;
  lastRecipeBonusDate: string | null;
  lastOtherBonusDate: string | null;
  dailyGrant: number;
  maxBalls: number;
}

interface Snapshot {
  ok: boolean;
  mode: "supabase" | "local";
  serverNow: number;
  nextSpawnAt: string | null;
  wildCount: number;
  maxWild: number;
  wild: WildItem[];
  recentCatches: CatchItem[];
  caught: SpeciesItem[];
  ranking: TrainerItem[];
  wallet: WalletInfo | null;
  totals: { caughtTotal: number; uniqueSpecies: number; trainers: number; wildCount: number };
}

type ThrowPhase = "throwing" | "caught" | "missed" | "already";

interface ThrowState {
  spawnId: number;
  pokemonId: number;
  shiny: boolean;
  phase: ThrowPhase;
  message?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 받침 유무에 따라 을/를 조사를 고른다 (예: 망나뇽을, 피카츄를) */
function objectParticle(name: string): string {
  const code = name.charCodeAt(name.length - 1);
  if (code < 0xac00 || code > 0xd7a3) return "을(를)";
  return (code - 0xac00) % 28 > 0 ? "을" : "를";
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function kstToday(ts: number): string {
  return new Date(ts + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function Sprite({
  id,
  shiny = false,
  className = "",
  silhouette = false,
}: {
  id: number;
  shiny?: boolean;
  className?: string;
  silhouette?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [id, shiny]);
  const src = failed ? "/pokemon-fallback.svg" : spriteUrl(id, shiny);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      draggable={false}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} ${silhouette ? "opacity-30 grayscale brightness-0" : ""}`}
      style={{ imageRendering: "pixelated" }}
    />
  );
}

function RarityBadge({ rarity, small = false }: { rarity: Rarity; small?: boolean }) {
  const m = RARITY_META[rarity];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full ring-1 ring-inset font-extrabold ${m.badgeCls} ${
        small ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
      }`}
    >
      {m.emoji} {m.label}
    </span>
  );
}

export default function PokemonPage() {
  const { editUnlocked, authorName, hydrated, showToast } = useWiki();
  const { refresh: refreshPresence } = usePokemonPresence();

  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState<"all" | "mine" | "found" | "undiscovered">("all");
  const [throwState, setThrowState] = useState<ThrowState | null>(null);
  const [busySpawn, setBusySpawn] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const lastAutoFetchRef = useRef(0);
  const fetchingRef = useRef(false);

  const fetchSnapshot = useCallback(async (opts?: { manual?: boolean }) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    if (opts?.manual) setRefreshing(true);
    try {
      const res = await fetch("/api/pokemon", { cache: "no-store", credentials: "same-origin" });
      const json = (await res.json().catch(() => null)) as Snapshot | null;
      if (json && json.ok) {
        setSnapshot(json);
        setClockOffset(json.serverNow - Date.now());
        setLoadError(false);
        refreshPresence();
      } else {
        setLoadError(true);
      }
    } catch {
      setLoadError(true);
    } finally {
      fetchingRef.current = false;
      setLoading(false);
      if (opts?.manual) setRefreshing(false);
    }
  }, [refreshPresence]);

  // 첫 로드 · 로그인 상태 변경 시 재조회
  useEffect(() => {
    if (!hydrated) return;
    void fetchSnapshot();
  }, [hydrated, editUnlocked, authorName, fetchSnapshot]);

  // 1초 카운트다운
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // 20초 주기 자동 새로고침 (다른 알바생 포획·새 출몰 반영)
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "hidden" || throwState || busySpawn !== null) return;
      void fetchSnapshot();
    }, 20000);
    return () => clearInterval(id);
  }, [fetchSnapshot, throwState, busySpawn]);

  const serverNow = now + clockOffset;
  const nextSpawnMs = snapshot?.nextSpawnAt ? new Date(snapshot.nextSpawnAt).getTime() : 0;
  const remainingMs = nextSpawnMs - serverNow;
  const wildFull = Boolean(snapshot && snapshot.wildCount >= snapshot.maxWild);

  // 카운트다운이 0에 닿으면 새 출몰 확인을 위해 자동 재조회 (과도한 호출 방지: 4초 간격)
  useEffect(() => {
    if (!snapshot || wildFull || throwState || busySpawn !== null) return;
    if (remainingMs <= 0 && now - lastAutoFetchRef.current > 4000) {
      lastAutoFetchRef.current = now;
      void fetchSnapshot();
    }
  }, [remainingMs, snapshot, wildFull, throwState, busySpawn, now, fetchSnapshot]);

  const trainerName = authorName || "";
  const loggedIn = Boolean(editUnlocked && trainerName);
  const wallet = snapshot?.wallet ?? null;
  const todayKst = kstToday(serverNow || Date.now());

  const speciesMap = useMemo(() => new Map((snapshot?.caught ?? []).map((s) => [s.pokemonId, s])), [snapshot]);
  const discoveredCount = speciesMap.size;
  const mySpecies = useMemo(
    () => (trainerName ? (snapshot?.caught ?? []).filter((s) => s.catchers.includes(trainerName)) : []),
    [snapshot, trainerName],
  );
  const myIds = useMemo(() => new Set(mySpecies.map((s) => s.pokemonId)), [mySpecies]);
  const myRankIdx = trainerName ? (snapshot?.ranking.findIndex((t) => t.trainerName === trainerName) ?? -1) : -1;
  const myRank = myRankIdx >= 0 ? myRankIdx + 1 : null;
  const myRecord = myRankIdx >= 0 && snapshot ? snapshot.ranking[myRankIdx] : null;

  const countForFilter = (f: "all" | "mine" | "found" | "undiscovered") => {
    if (f === "all") return POKEMON_TOTAL;
    if (f === "mine") return myIds.size;
    if (f === "found") return discoveredCount;
    return POKEMON_TOTAL - discoveredCount;
  };

  const throwBall = async (spawn: WildItem) => {
    if (busySpawn !== null) return;
    if (!loggedIn) {
      showToast("로그인하면 몬스터볼을 던질 수 있어요!", "info");
      requestUnlock();
      return;
    }
    if (wallet && wallet.balls <= 0) {
      showToast("몬스터볼이 없어요! 매일 3개 충전 · 레시피/수정 보너스로 하루 +2개까지 받을 수 있어요.", "error");
      return;
    }
    setBusySpawn(spawn.id);
    setThrowState({ spawnId: spawn.id, pokemonId: spawn.pokemonId, shiny: spawn.shiny, phase: "throwing" });
    const name = getPokemon(spawn.pokemonId)?.name ?? "포켓몬";
    try {
      // 몬스터볼 흔들림 연출을 잠깐 보여준 뒤 서버 판정
      await sleep(1100);
      const res = await fetch("/api/pokemon/catch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ spawnId: spawn.id }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: string;
        error?: string;
        balls?: number;
        caughtBy?: string;
        pokemonId?: number;
        shiny?: boolean;
      };

      if (res.status === 200 && json.result === "caught") {
        setThrowState({
          spawnId: spawn.id,
          pokemonId: spawn.pokemonId,
          shiny: spawn.shiny,
          phase: "caught",
          message: `잡았다! ${name}${spawn.shiny ? " ✨" : ""}`,
        });
        showToast(`🎉 ${spawn.shiny ? "이로치 " : ""}${name}${objectParticle(name)} 잡았어요!`);
        setSnapshot((prev) =>
          prev && typeof json.balls === "number"
            ? { ...prev, wallet: prev.wallet ? { ...prev.wallet, balls: json.balls } : prev.wallet }
            : prev,
        );
        await sleep(1700);
        await fetchSnapshot();
        setThrowState(null);
        return;
      }

      if (res.status === 200 && json.result === "missed") {
        setThrowState({
          spawnId: spawn.id,
          pokemonId: spawn.pokemonId,
          shiny: spawn.shiny,
          phase: "missed",
          message: `앗, 놓쳤어요! ${name}${objectParticle(name)} 아직 야생에 있어요`,
        });
        showToast(`💨 아쉽게 놓쳤어요! 볼 1개 소모 · 남은 볼 ${json.balls ?? 0}개`, "info");
        await sleep(1500);
        await fetchSnapshot();
        setThrowState(null);
        return;
      }

      if (res.status === 409) {
        setThrowState({
          spawnId: spawn.id,
          pokemonId: spawn.pokemonId,
          shiny: spawn.shiny,
          phase: "already",
          message: json.error || "앗! 방금 다른 알바생이 먼저 잡았어요!",
        });
        showToast(json.error || "앗! 방금 다른 알바생이 먼저 잡았어요! (볼은 그대로예요)", "error");
        await sleep(1600);
        await fetchSnapshot();
        setThrowState(null);
        return;
      }

      // 볼 없음 · 로그인 만료 등
      showToast(json.error || "포획에 실패했어요.", "error");
      await fetchSnapshot();
      setThrowState(null);
    } catch {
      showToast("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", "error");
      setThrowState(null);
    } finally {
      setBusySpawn(null);
    }
  };

  const visibleSpecies = useMemo(() => {
    return POKEMON_LIST.filter((p) => {
      const found = speciesMap.has(p.id);
      if (filter === "mine") return myIds.has(p.id);
      if (filter === "found") return found;
      if (filter === "undiscovered") return !found;
      return true;
    });
  }, [filter, speciesMap, myIds]);

  const nextSpawnLabel = (() => {
    if (!snapshot) return "";
    if (wildFull) return `🌿 야생 슬롯 가득 (${snapshot.wildCount}/${snapshot.maxWild}) · 한 마리 잡히면 바로 새 출몰!`;
    if (remainingMs <= 0) return "✨ 곧 새 야생 포켓몬이 출몰해요!";
    return `⏳ 다음 야생 출몰까지 ${formatCountdown(remainingMs)}`;
  })();

  return (
    <div className="space-y-4">
      {/* ── 헤더 + 내 지갑 ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-rose-500 via-red-500 to-amber-400 p-4 text-white shadow-card sm:p-5">
        <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-white/15" aria-hidden />
        <div className="pointer-events-none absolute -bottom-12 right-10 h-32 w-32 rounded-full bg-white/10" aria-hidden />
        <div className="pointer-events-none absolute right-4 top-6 text-6xl opacity-25" aria-hidden>
          🔴
        </div>
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-lg font-extrabold leading-tight tracking-tight sm:text-xl">🔴 실시간 야생 포켓몬 도감</h1>
              <p className="mt-0.5 text-[11px] font-semibold text-white/85">
                랜덤 출몰 · 선착순 포획 · 안 잡으면 계속 남아요
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchSnapshot({ manual: true })}
              disabled={refreshing}
              className="shrink-0 rounded-xl bg-white/20 px-3 py-2 text-xs font-bold backdrop-blur-sm transition active:scale-95 disabled:opacity-60"
              aria-label="새로고침"
            >
              {refreshing ? "🔄 …" : "🔄 새로고침"}
            </button>
          </div>

          {/* 트레이너 지갑 */}
          <div className="mt-3 rounded-2xl bg-white/15 p-3 backdrop-blur-sm">
            {loggedIn ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <Avatar name={trainerName} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold">{trainerName}</p>
                  <p className="text-[11px] font-semibold text-white/85">🎮 트레이너 로그인됨</p>
                </div>
                <div className="rounded-2xl bg-white px-3.5 py-2 text-center text-ink-900 shadow-sm">
                  <p className="text-[10px] font-bold text-ink-500">오늘 남은 몬스터볼</p>
                  <p className="text-xl font-extrabold leading-tight">
                    🔴 {wallet?.balls ?? 0}개
                    <span className="ml-1 text-[10px] font-bold text-ink-400">/ 최대 {wallet?.maxBalls ?? 30}</span>
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold">🎮 트레이너로 참여하기</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-white/85">
                    닉네임과 개인 비밀번호로 로그인하면 매일 몬스터볼 3개를 받아요.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => requestUnlock()}
                  className="shrink-0 rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold text-rose-600 shadow-sm active:scale-95"
                >
                  🔐 로그인
                </button>
              </div>
            )}

            {loggedIn && wallet && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold text-white/90">
                <span>🎁 매일 {wallet.dailyGrant}개 자동 충전</span>
                <span>
                  📖 레시피 보너스 +1 ·{" "}
                  {wallet.lastRecipeBonusDate === todayKst ? "오늘 받음 ✅" : "오늘 아직 안 받음"}
                </span>
                <span>
                  📍 수정 보너스 +1 · {wallet.lastOtherBonusDate === todayKst ? "오늘 받음 ✅" : "오늘 아직 안 받음"}
                </span>
              </div>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-white/95">{loading && !snapshot ? "불러오는 중…" : nextSpawnLabel}</p>
            {snapshot && (
              <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                🌿 야생 {snapshot.wildCount}/{snapshot.maxWild}
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-all duration-700"
              style={{ width: `${Math.min(100, ((snapshot?.wildCount ?? 0) / (snapshot?.maxWild ?? 6)) * 100)}%` }}
            />
          </div>
        </div>
      </section>

      {loadError && !snapshot && (
        <div className="rounded-3xl bg-white p-5 text-center shadow-card ring-1 ring-ink-100/60">
          <p className="text-2xl">⚠️</p>
          <p className="mt-1 text-sm font-extrabold text-ink-900">포켓몬 도감을 불러오지 못했어요.</p>
          <button
            type="button"
            onClick={() => void fetchSnapshot({ manual: true })}
            className="mt-3 rounded-xl bg-ink-900 px-4 py-2 text-xs font-bold text-white active:scale-95"
          >
            다시 시도
          </button>
        </div>
      )}

      {/* ── 🏆 트레이너 랭킹 (상단 — 1~3등 + 내 순위 한눈에) ─────────────── */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-ink-900">🏆 트레이너 랭킹</h2>
          <span className="text-[11px] font-bold text-ink-400">트레이너 {snapshot?.ranking.length ?? 0}명</span>
        </div>

        {!snapshot || snapshot.ranking.length === 0 ? (
          <div className="rounded-2xl bg-ink-50 px-4 py-5 text-center">
            <p className="text-3xl" aria-hidden>
              🏆
            </p>
            <p className="mt-2 text-sm font-extrabold text-ink-800">아직 랭킹이 비어 있어요</p>
            <p className="mt-1 text-xs text-ink-500">첫 포획으로 1위를 차지해 보세요!</p>
            {loggedIn && (
              <p className="mt-2 text-[11px] font-bold text-ink-500">
                내 순위: <span className="text-rose-600">아직 포획 전</span> · 첫 몬스터볼을 던져 보세요!
              </p>
            )}
          </div>
        ) : (
          <>
            {/* 1~3등 포디움 */}
            <div className="grid grid-cols-3 gap-1.5">
              {[1, 0, 2].map((slot) => {
                const t = snapshot.ranking[slot];
                const medal = ["🥇", "🥈", "🥉"][slot];
                const orderCls = slot === 0 ? "order-2" : slot === 1 ? "order-1" : "order-3";
                if (!t) {
                  return (
                    <div
                      key={`empty-${slot}`}
                      className={`${orderCls} flex min-h-[104px] items-center justify-center rounded-2xl bg-ink-50/70 p-2 text-center text-[10px] font-semibold text-ink-300 ring-1 ring-ink-100`}
                    >
                      {medal} 아직 없음
                    </div>
                  );
                }
                const isMe = t.trainerName === trainerName;
                return (
                  <div
                    key={t.trainerName}
                    className={`${orderCls} relative flex flex-col items-center rounded-2xl p-2 text-center ring-1 ${
                      isMe ? "bg-emerald-50 ring-emerald-300" : "bg-gradient-to-br from-amber-50/70 to-ink-50/70 ring-ink-100"
                    } ${slot === 0 ? "pb-3 pt-2.5" : "mt-2"}`}
                  >
                    <span className="text-xl leading-none" aria-hidden>
                      {medal}
                    </span>
                    <Avatar name={t.trainerName} size="sm" />
                    <p className="mt-1 w-full truncate text-[11px] font-extrabold text-ink-900">
                      {t.trainerName}
                      {isMe ? " (나)" : ""}
                    </p>
                    <p className="text-[10px] font-bold text-ink-600">총 {t.total}마리</p>
                    <p className="text-[9px] font-semibold text-ink-400">
                      도감 {t.unique}종{t.shiny > 0 ? ` · ✨${t.shiny}` : ""}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* 내 순위 */}
            {loggedIn && (
              <div
                className={`mt-2 flex items-center gap-2.5 rounded-2xl px-3 py-2.5 ring-1 ${
                  myRank ? "bg-emerald-50 ring-emerald-200" : "bg-ink-50 ring-ink-100"
                }`}
              >
                <span className="w-8 shrink-0 text-center text-sm font-extrabold text-ink-500">
                  {myRank ? `${myRank}위` : "—"}
                </span>
                <Avatar name={trainerName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-ink-900">{trainerName} (내 순위)</p>
                  <p className="text-[11px] font-semibold text-ink-500">
                    {myRecord
                      ? `총 ${myRecord.total}마리 · 도감 ${myRecord.unique}종${myRecord.shiny > 0 ? ` · ✨ 이로치 ${myRecord.shiny}` : ""}${
                          myRecord.legendary > 0 ? ` · 🟡 전설 ${myRecord.legendary}` : ""
                        }`
                      : "아직 포획 전이에요 · 첫 몬스터볼을 던져 보세요!"}
                  </p>
                </div>
                {myRecord && (
                  <span className="shrink-0 text-[10px] font-semibold text-ink-400">{relativeTime(myRecord.lastAt)}</span>
                )}
              </div>
            )}

            {/* 4위 이하 (상위 10명까지) */}
            {snapshot.ranking.length > 3 && (
              <ol className="mt-2 space-y-1.5">
                {snapshot.ranking.slice(3, 10).map((t, i) => (
                  <li
                    key={t.trainerName}
                    className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 ${
                      t.trainerName === trainerName ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-ink-50/60"
                    }`}
                  >
                    <span className="w-5 shrink-0 text-center text-[11px] font-extrabold text-ink-400">{i + 4}</span>
                    <Avatar name={t.trainerName} size="xs" />
                    <p className="min-w-0 flex-1 truncate text-xs font-bold text-ink-800">
                      {t.trainerName}
                      {t.trainerName === trainerName ? " (나)" : ""}
                    </p>
                    <span className="shrink-0 text-[10px] font-semibold text-ink-500">
                      {t.total}마리 · {t.unique}종{t.shiny > 0 ? ` · ✨${t.shiny}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {snapshot.ranking.length > 10 && (
              <p className="mt-1.5 text-center text-[10px] font-semibold text-ink-400">
                상위 10명 표시 · 총 {snapshot.ranking.length}명 참여 중
              </p>
            )}
          </>
        )}
      </section>

      {/* ── 🌿 야생 출몰 구역 ──────────────────────────────────────────── */}
      <section>
        <div className="mb-2 flex items-end justify-between px-1">
          <div>
            <h2 className="text-base font-extrabold text-ink-900">🌿 야생 출몰 구역</h2>
            <p className="mt-0.5 text-xs font-semibold text-ink-500">
              다른 알바생보다 먼저 던져 잡아야 내 도감에 들어와요!
            </p>
          </div>
          {snapshot && snapshot.mode === "local" && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
              로컬 모드
            </span>
          )}
        </div>

        {!snapshot ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-3xl bg-white/70 ring-1 ring-ink-100" />
            ))}
          </div>
        ) : snapshot.wild.length === 0 ? (
          <div className="rounded-3xl bg-white px-4 py-8 text-center shadow-card ring-1 ring-ink-100/60">
            <p className="text-4xl" aria-hidden>
              🌙
            </p>
            <p className="mt-2 text-sm font-extrabold text-ink-900">지금은 야생 포켓몬이 없어요</p>
            <p className="mt-1 text-xs font-semibold text-ink-500">{nextSpawnLabel}</p>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {snapshot.wild.map((spawn) => {
              const p = getPokemon(spawn.pokemonId);
              if (!p) return null;
              const meta = RARITY_META[spawn.rarity];
              const active = throwState?.spawnId === spawn.id ? throwState : null;
              const isThrowing = busySpawn !== null;
              return (
                <article
                  key={spawn.id}
                  className={`relative overflow-hidden rounded-3xl bg-white p-3 shadow-card ring-2 transition ${meta.ringCls} ${
                    active?.phase === "caught" ? "pk-glow" : ""
                  }`}
                >
                  <div className={`relative flex items-center gap-3 rounded-2xl bg-gradient-to-br ${meta.glowCls} p-3`}>
                    {spawn.shiny && (
                      <span className="absolute right-2 top-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-300">
                        ✨ 이로치
                      </span>
                    )}
                    <div className={`flex h-24 w-24 shrink-0 items-center justify-center ${active ? "pk-card-bounce" : "pk-idle-float"}`}>
                      <Sprite
                        id={p.id}
                        shiny={spawn.shiny}
                        className="h-24 w-24 object-contain drop-shadow-md"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <RarityBadge rarity={spawn.rarity} />
                        <span className="text-[10px] font-bold text-ink-400">#{String(p.id).padStart(3, "0")}</span>
                      </div>
                      <p className="mt-1 truncate text-lg font-extrabold leading-tight text-ink-900">
                        {p.name} {spawn.shiny ? "✨" : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.types.map((t) => (
                          <span key={t} className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-ink-600 ring-1 ring-ink-200">
                            {t}
                          </span>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] font-bold text-ink-600">
                        🎯 포획 확률 <span className="text-rose-600">{spawn.catchRate}%</span>
                        <span className="ml-1.5 font-semibold text-ink-400">· {relativeTime(spawn.spawnedAt)} 출몰</span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void throwBall(spawn)}
                    disabled={isThrowing || (loggedIn && wallet !== null && wallet.balls <= 0)}
                    className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-sm font-extrabold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50 ${
                      spawn.rarity === "legendary"
                        ? "bg-gradient-to-r from-amber-500 to-orange-500"
                        : spawn.rarity === "epic"
                          ? "bg-gradient-to-r from-violet-500 to-fuchsia-500"
                          : spawn.rarity === "rare"
                            ? "bg-gradient-to-r from-sky-500 to-blue-500"
                            : "bg-rose-500"
                    }`}
                  >
                    {busySpawn === spawn.id ? "몬스터볼 던지는 중…" : loggedIn && wallet !== null && wallet.balls <= 0 ? "🔴 몬스터볼 없음" : "🔴 몬스터볼 던지기"}
                  </button>

                  {/* 던지는 동안 / 포획 결과 연출 */}
                  {active && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/85 p-4 text-center backdrop-blur-[2px]">
                      {active.phase === "throwing" && (
                        <>
                          <span className="pk-ball-shake text-6xl" aria-hidden>
                            🔴
                          </span>
                          <p className="text-sm font-extrabold text-ink-700">흔들… 흔들… 흔들…</p>
                        </>
                      )}
                      {active.phase === "caught" && (
                        <>
                          <div className="pk-pop flex items-center gap-1">
                            <span className="text-5xl" aria-hidden>
                              🎉
                            </span>
                            <Sprite id={active.pokemonId} shiny={active.shiny} className="h-16 w-16 object-contain" />
                          </div>
                          <p className="text-base font-extrabold text-emerald-600">{active.message}</p>
                          <p className="text-[11px] font-bold text-ink-500">공용 도감과 랭킹에 반영됐어요!</p>
                        </>
                      )}
                      {active.phase === "missed" && (
                        <>
                          <span className="pk-pop text-5xl" aria-hidden>
                            💨
                          </span>
                          <p className="text-sm font-extrabold text-rose-600">{active.message}</p>
                          <p className="text-[11px] font-bold text-ink-500">볼만 소모됐어요. 다시 도전해 보세요!</p>
                        </>
                      )}
                      {active.phase === "already" && (
                        <>
                          <span className="pk-pop text-5xl" aria-hidden>
                            😱
                          </span>
                          <p className="text-sm font-extrabold text-ink-800">{active.message}</p>
                          <p className="text-[11px] font-bold text-ink-500">차감한 몬스터볼은 그대로 돌려받았어요.</p>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 📜 최근 포획 피드 ───────────────────────────────────────────── */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-ink-900">📜 최근 포획 피드</h2>
          <span className="text-[11px] font-bold text-ink-400">
            총 {snapshot?.totals.caughtTotal ?? 0}마리 포획
          </span>
        </div>
        {!snapshot || snapshot.recentCatches.length === 0 ? (
          <div className="rounded-2xl bg-ink-50 px-4 py-6 text-center">
            <p className="text-3xl" aria-hidden>
              🥚
            </p>
            <p className="mt-2 text-sm font-extrabold text-ink-800">아직 포획 기록이 없어요</p>
            <p className="mt-1 text-xs text-ink-500">첫 번째 야생 포켓몬을 잡고 피드의 주인공이 되어 보세요!</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {snapshot.recentCatches.map((c) => {
              const p = getPokemon(c.pokemonId);
              return (
                <li key={c.id} className="flex items-center gap-2.5 rounded-2xl bg-ink-50/70 px-2.5 py-2">
                  <Sprite id={c.pokemonId} shiny={c.shiny} className="h-9 w-9 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-ink-800">
                      <b className="text-rose-600">{c.caughtBy}</b>님이{" "}
                      <b>
                        {c.shiny ? "✨ " : ""}
                        {p?.name ?? `#${c.pokemonId}`}
                      </b>
                      {p ? objectParticle(p.name) : "을(를)"} 잡았어요!
                    </p>
                    <p className="text-[10px] font-semibold text-ink-400">{fullTime(c.caughtAt)}</p>
                  </div>
                  <span className="shrink-0 text-[10px] font-bold text-ink-400">{relativeTime(c.caughtAt)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── 📖 공용 포켓몬 도감 ─────────────────────────────────────────── */}
      <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink-900">
            📖 공용 포켓몬 도감 <span className="text-sm font-bold text-brand-600">({discoveredCount} / {POKEMON_TOTAL})</span>
          </h2>
          <span className="text-[11px] font-bold text-ink-400">전체 151마리</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-400 transition-all duration-500"
            style={{ width: `${(discoveredCount / POKEMON_TOTAL) * 100}%` }}
          />
        </div>

        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { k: "all", label: "전체" },
              { k: "mine", label: "내가 잡은 것" },
              { k: "found", label: "매장 발견" },
              { k: "undiscovered", label: "미발견" },
            ] as const
          ).map((f) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setFilter(f.k)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                filter === f.k ? "bg-ink-900 text-white" : "bg-ink-50 text-ink-500 ring-1 ring-ink-200"
              }`}
            >
              {f.label} {countForFilter(f.k)}
            </button>
          ))}
        </div>

        {visibleSpecies.length === 0 ? (
          <div className="mt-3 rounded-2xl bg-ink-50 px-4 py-8 text-center">
            <p className="text-3xl" aria-hidden>
              🔎
            </p>
            <p className="mt-2 text-sm font-extrabold text-ink-800">
              {filter === "mine" && !loggedIn ? "로그인하면 내가 잡은 포켓몬을 모아 볼 수 있어요" : "해당하는 포켓몬이 없어요"}
            </p>
            {filter === "mine" && !loggedIn && (
              <button
                type="button"
                onClick={() => requestUnlock()}
                className="mt-3 rounded-xl bg-ink-900 px-4 py-2 text-xs font-bold text-white active:scale-95"
              >
                🔐 로그인
              </button>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {visibleSpecies.map((p) => {
              const rec = speciesMap.get(p.id);
              const mine = myIds.has(p.id);
              const meta = RARITY_META[p.rarity];
              if (!rec) {
                return (
                  <div
                    key={p.id}
                    className="relative flex flex-col items-center rounded-2xl bg-ink-50/80 p-2.5 text-center ring-1 ring-ink-100"
                  >
                    <span className="absolute left-2 top-2 text-[9px] font-bold text-ink-400">
                      #{String(p.id).padStart(3, "0")}
                    </span>
                    <Sprite id={p.id} silhouette className="mt-3 h-14 w-14 object-contain" />
                    <p className="mt-1 text-xs font-extrabold text-ink-400">???</p>
                    <p className="text-[10px] font-semibold text-ink-400">아직 미발견</p>
                  </div>
                );
              }
              return (
                <div
                  key={p.id}
                  className={`relative flex flex-col items-center rounded-2xl bg-gradient-to-br ${meta.glowCls} p-2.5 text-center ring-1 ${
                    mine ? "ring-2 ring-emerald-400" : "ring-ink-100"
                  }`}
                >
                  <span className="absolute left-2 top-2 text-[9px] font-bold text-ink-400">
                    #{String(p.id).padStart(3, "0")}
                  </span>
                  {mine && (
                    <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                      ✅ 내가 잡음
                    </span>
                  )}
                  <Sprite id={p.id} shiny={rec.shinyCount > 0} className="mt-3 h-14 w-14 object-contain" />
                  <p className="mt-1 truncate text-xs font-extrabold text-ink-900">
                    {p.name} {rec.shinyCount > 0 ? "✨" : ""}
                  </p>
                  <div className="mt-0.5 flex flex-wrap justify-center gap-0.5">
                    <RarityBadge rarity={p.rarity} small />
                  </div>
                  <p className="mt-1 text-[9px] font-bold leading-tight text-ink-500">
                    최초 발견 <span className="text-ink-800">{rec.firstBy}</span>
                  </p>
                  <p className="text-[9px] font-semibold text-ink-400">
                    총 {rec.count}회{rec.shinyCount > 0 ? ` · 이로치 ${rec.shinyCount}` : ""}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="px-2 pb-2 text-center text-[10px] leading-relaxed text-ink-400">
        🔴 오늘 접속 시 +3개 · 미접속 일수마다 +1개씩 누적 충전(최대 30개) · 레시피 작성·수정 +1(하루 1회) · 재료 지도·가이드 수정 +1(하루 1회)
        <br />
        포켓몬 스프라이트: PokeAPI sprites · 1세대 151마리
      </p>
    </div>
  );
}
