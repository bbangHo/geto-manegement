"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { usePokemonPresence } from "@/components/PokemonPresence";
import { useWiki } from "@/components/WikiProvider";
import { computeContributors } from "@/lib/contributors";
import { categoryEmoji, normalize, relativeTime, won } from "@/lib/format";
import { requestUnlock } from "@/lib/ui";
import type { MenuItem } from "@/lib/types";

const CATEGORY_ORDER = ["음료수", "식사류", "라면", "간식", "신메뉴.이벤트", "핫도그", "세트메뉴", "토핑", "반찬"];

const HUB_ITEMS = [
  {
    href: "/storage",
    icon: "📍",
    title: "재료 지도",
    desc: "냉장고·선반·수납장·조리기 위치를 사진 핀으로 바로 찾기",
    iconCls: "bg-sky-50 text-sky-600 ring-sky-100",
  },
  {
    href: "/guide",
    icon: "📖",
    title: "근무 가이드",
    desc: "우선순위·주의사항·재료·기기·FAQ",
    iconCls: "bg-brand-50 text-brand-600 ring-brand-100",
  },
  {
    href: "/guide?tab=bowls-syrups",
    icon: "🥣",
    title: "그릇·시럽·헷갈리는 재료",
    desc: "튤립그릇·시럽·돈까스 구분 사진",
    iconCls: "bg-violet-50 text-violet-600 ring-violet-100",
  },
  {
    href: "/guide?tab=counter-program",
    icon: "🖥️",
    title: "카운터 프로그램 & 단말기",
    desc: "스마트로 카드 취소·게토 환불·단축키",
    iconCls: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  },
  {
    href: "/guide?tab=portioning-guide",
    icon: "⚖️",
    title: "냉동 소분 기준 (g)",
    desc: "기존 재료 무게 재고 똑같이 소분 · g 기록",
    iconCls: "bg-indigo-50 text-indigo-600 ring-indigo-100",
  },
  {
    href: "/guide?tab=feature-requests",
    icon: "💡",
    title: "기능 건의",
    desc: "있으면 좋은 기능 · 개선 의견 남기기",
    iconCls: "bg-yellow-50 text-yellow-600 ring-yellow-100",
  },
  {
    href: "/contributors",
    icon: "🏆",
    title: "기여자 명예의 전당",
    desc: "위키를 함께 채운 알바생 랭킹",
    iconCls: "bg-amber-50 text-amber-600 ring-amber-100",
  },
  {
    href: "/pokemon",
    icon: "🔴",
    title: "포켓몬 도감",
    desc: "랜덤 출몰 · 선착순 포획 · 공용 도감",
    iconCls: "bg-rose-50 text-rose-600 ring-rose-100",
  },
];

function matchesQuery(m: MenuItem, q: string): boolean {
  const tokens = q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/\s+/g, ""))
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = normalize(
    [
      m.name,
      m.category,
      m.summary,
      m.statusLabel,
      ...(m.badges || []),
      ...(m.ingredients || []),
      ...(m.tips || []),
      ...(m.steps || []).map((s) => `${s.text} ${s.tip ?? ""}`),
      m.note ?? "",
    ].join(" "),
  );
  return tokens.every((t) => hay.includes(t));
}

export default function HomePage() {
  const { data, editUnlocked, showToast } = useWiki();
  const { wildCount } = usePokemonPresence();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [showCategories, setShowCategories] = useState(false);

  const menus = data.menus;
  const liveStats = useMemo(() => {
    const byStatus = { full: 0, packaged: 0, needs: 0 };
    const byCat = new Map<string, number>();
    let withPhotos = 0;
    for (const m of menus) {
      byStatus[m.status] += 1;
      byCat.set(m.category, (byCat.get(m.category) ?? 0) + 1);
      if (m.thumb) withPhotos += 1;
    }
    return { byStatus, byCat, withPhotos };
  }, [menus]);

  const contributors = useMemo(() => computeContributors(data.revisions), [data.revisions]);
  const recent = data.revisions.slice(0, 5);

  const quickResults = useMemo(() => {
    const term = q.trim();
    if (!term) return [];
    return menus.filter((m) => matchesQuery(m, term)).slice(0, 8);
  }, [menus, q]);

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/menu?q=${encodeURIComponent(term)}` : "/menu");
  };

  const startEdit = () => {
    if (editUnlocked) {
      router.push("/menu?status=needs");
      showToast("채워 볼 메뉴를 골라 레시피를 편집해 보세요 ✏️", "info");
    } else {
      requestUnlock();
    }
  };

  return (
    <div className="space-y-4">
      {/* 히어로 + 최상단 빠른 메뉴 검색 */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 via-brand-500 to-amber-400 p-4 text-white shadow-card sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/15" aria-hidden />
        <div className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-white/10" aria-hidden />
        <div className="pointer-events-none absolute right-8 top-16 text-6xl opacity-20" aria-hidden>
          🍜
        </div>
        <div className="relative">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold backdrop-blur-sm">
              📱 신규 알바생을 위한 모바일 위키
            </span>
            <span className="text-[11px] font-bold text-white/85">메뉴 {menus.length} · 가이드 {data.guidelines.length}</span>
          </div>
          <h1 className="mt-2 text-xl font-extrabold leading-tight tracking-tight sm:text-2xl">
            {data.store.name} <span className="text-amber-100">알바 가이드 &amp; 레시피 위키</span>
          </h1>

          <form onSubmit={onSearch} className="mt-3 flex items-center gap-2 rounded-2xl bg-white p-2 shadow-xl ring-4 ring-white/25">
            <span className="pl-2 text-xl text-ink-400" aria-hidden>
              🔍
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="메뉴·레시피 검색 (예: 냉라면, 김치찌개, 어묵우동)"
              className="min-w-0 flex-1 bg-transparent px-1 py-3 text-base font-bold text-ink-900 outline-none placeholder:text-[13px] placeholder:font-medium placeholder:text-ink-400"
              aria-label="빠른 메뉴 검색"
              enterKeyHint="search"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="검색어 지우기"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-sm font-bold text-ink-500 active:scale-90"
              >
                ✕
              </button>
            )}
            <button type="submit" className="shrink-0 rounded-xl bg-ink-900 px-5 py-3 text-sm font-bold text-white transition active:scale-95">
              검색
            </button>
          </form>
          <p className="mt-2 text-xs font-semibold text-white/85">
            주문받으면 바로 검색! 메뉴 이름·재료·조리법까지 한 번에 찾아요.
          </p>

          <div className="mt-3 grid grid-cols-4 gap-2">
            {[
              { label: "메뉴", value: `${menus.length}개`, icon: "🍽️" },
              { label: "정식 레시피", value: `${liveStats.byStatus.full}개`, icon: "✅" },
              { label: "사진 매칭", value: `${liveStats.withPhotos}/${menus.length}`, icon: "📷" },
              { label: "가이드 탭", value: `${data.guidelines.length}개`, icon: "📋" },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl bg-white/15 px-2.5 py-1.5 backdrop-blur-sm">
                <p className="truncate text-[10px] font-semibold text-white/80">
                  {s.icon} {s.label}
                </p>
                <p className="text-base font-extrabold leading-tight sm:text-lg">{s.value}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {!q.trim() ? (
        <>
          {/* 업무·운영 허브 */}
          <section>
            <div className="mb-2 flex items-end justify-between px-1">
              <div>
                <h2 className="text-base font-extrabold text-ink-900">🗂 업무·운영 허브</h2>
                <p className="mt-0.5 text-xs font-semibold text-ink-500">음식 외에 근무 중 자주 찾는 것들을 모았어요</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {HUB_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="relative flex flex-col gap-2 rounded-3xl bg-white p-3.5 shadow-card ring-1 ring-ink-100/60 transition hover:shadow-lg active:scale-[0.98]"
                >
                  {item.href === "/pokemon" && wildCount > 0 && (
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 ring-1 ring-emerald-200">
                      🌿 야생 {wildCount}마리
                    </span>
                  )}
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-2xl text-2xl ring-1 ${item.iconCls}`}
                    aria-hidden
                  >
                    {item.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-extrabold leading-snug text-ink-900">{item.title}</p>
                    <p className="mt-0.5 text-[11px] font-semibold leading-relaxed text-ink-500">{item.desc}</p>
                  </div>
                  <span className="text-[11px] font-bold text-brand-600">바로가기 →</span>
                </Link>
              ))}
            </div>
          </section>

          {/* 카테고리별 보기 — 접기/펼치기 보조 토글 */}
          <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
            <button
              type="button"
              onClick={() => setShowCategories((v) => !v)}
              aria-expanded={showCategories}
              className="flex w-full items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-ink-900">🍽️ 카테고리별 보기</h2>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-500">
                  급할 땐 위 검색창이 제일 빨라요 · 카테고리는 보조용
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-ink-50 px-3 py-1.5 text-[11px] font-bold text-ink-600 ring-1 ring-ink-200">
                {showCategories ? "접기 ▲" : "펼치기 ▼"}
              </span>
            </button>
            {showCategories && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {CATEGORY_ORDER.filter((c) => liveStats.byCat.has(c)).map((cat) => (
                  <Link
                    key={cat}
                    href={`/menu?category=${encodeURIComponent(cat)}`}
                    className="flex flex-col items-center gap-1 rounded-2xl bg-ink-50 px-2 py-3 text-center transition hover:bg-brand-50 active:scale-95"
                  >
                    <span className="text-2xl" aria-hidden>
                      {categoryEmoji(cat)}
                    </span>
                    <span className="text-xs font-bold text-ink-800">
                      {cat === "신메뉴.이벤트" ? "신메뉴·이벤트" : cat}
                    </span>
                    <span className="text-[10px] font-semibold text-ink-400">{liveStats.byCat.get(cat)}개</span>
                  </Link>
                ))}
                <Link
                  href="/menu"
                  className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-brand-50 px-2 py-3 text-center ring-1 ring-brand-200 transition active:scale-95"
                >
                  <span className="text-2xl" aria-hidden>
                    🗂
                  </span>
                  <span className="text-xs font-bold text-brand-700">전체 메뉴</span>
                  <span className="text-[10px] font-semibold text-brand-600">{menus.length}개 →</span>
                </Link>
              </div>
            )}
          </section>
        </>
      ) : (
        /* 검색어 입력 시: 바로 아래에 실시간 검색 결과 미리보기 */
        <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink-900">
              🔎 검색 결과 <span className="text-sm font-bold text-ink-400">{quickResults.length}개</span>
            </h2>
            <Link
              href={`/menu?q=${encodeURIComponent(q.trim())}`}
              className="shrink-0 text-xs font-bold text-brand-600"
            >
              전체 결과 보기 →
            </Link>
          </div>
          {quickResults.length === 0 ? (
            <div className="rounded-2xl bg-ink-50 px-4 py-6 text-center">
              <p className="text-3xl" aria-hidden>
                🔍
              </p>
              <p className="mt-2 text-sm font-extrabold text-ink-800">&apos;{q.trim()}&apos;에 맞는 메뉴가 없어요</p>
              <p className="mt-1 text-xs text-ink-500">다른 이름으로 검색하거나 전체 메뉴 목록에서 찾아보세요.</p>
              <Link href="/menu" className="mt-3 inline-block rounded-xl bg-ink-900 px-4 py-2 text-xs font-bold text-white">
                전체 메뉴 보기
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {quickResults.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`/recipe/${m.id}`}
                    className="flex items-center gap-3 rounded-2xl bg-ink-50/60 p-2.5 ring-1 ring-ink-100 transition hover:bg-brand-50/60 active:scale-[0.99]"
                  >
                    {m.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.thumb} alt={m.name} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white text-2xl" aria-hidden>
                        {categoryEmoji(m.category)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-extrabold text-ink-900">{m.name}</p>
                        {m.status === "needs" && (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            작성 필요
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-ink-500">{m.summary}</p>
                      <p className="text-[11px] font-semibold text-ink-400">
                        {categoryEmoji(m.category)} {m.category}
                        {m.price != null ? ` · ${won(m.price)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-ink-300" aria-hidden>
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 레시피 작성 필요 */}
      <section className="flex items-center gap-3 rounded-3xl border border-amber-200 bg-amber-50/80 p-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-2xl">✏️</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold text-amber-900">
            {liveStats.byStatus.needs}개 메뉴는 아직 레시피가 비어 있어요
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-amber-800/80">
            아는 조리법·사진을 남겨서 위키를 같이 채워 주세요. 남긴 이름은 기여자 명예의 전당에 올라가요!
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-1.5">
          <Link href="/menu?status=needs" className="rounded-xl bg-amber-500 px-3 py-2 text-center text-xs font-bold text-white active:scale-95">
            채울 메뉴 보기
          </Link>
          {!editUnlocked && (
            <button type="button" onClick={startEdit} className="rounded-xl bg-white px-3 py-2 text-center text-xs font-bold text-amber-700 ring-1 ring-amber-300 active:scale-95">
              🔒 편집 시작
            </button>
          )}
        </div>
      </section>

      {/* 음료 기준선 배너 */}
      <Link
        href="/guide?tab=cup-guide"
        className="flex items-center gap-3 rounded-3xl bg-white p-3 shadow-card ring-1 ring-ink-100/60 transition hover:shadow-lg active:scale-[0.99]"
      >
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-brand-50 p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/notion/cup-guide.jpg" alt="신버전 투명컵 기준선 1·2·3" className="h-full w-full object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-brand-600">🥤 음료 계량 통일</p>
          <p className="mt-0.5 text-[15px] font-extrabold leading-snug text-ink-900">신버전 투명컵 기준선 1 · 2 · 3</p>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-500">
            아이스아메리카노·달달구리초코·미숫가루라떼 등 모든 음료는 이 기준선으로 계량해요.
          </p>
        </div>
        <span className="shrink-0 text-ink-300" aria-hidden>
          ›
        </span>
      </Link>

      <div className="grid gap-4 md:grid-cols-2">
        {/* 최근 편집 */}
        <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-ink-900">🕘 최근 편집</h2>
            <Link href="/history" className="text-xs font-bold text-brand-600">
              전체 역사 →
            </Link>
          </div>
          {recent.length === 0 ? (
            <div className="rounded-2xl bg-ink-50 p-4 text-center">
              <p className="text-2xl" aria-hidden>
                ✍️
              </p>
              <p className="mt-1 text-sm font-bold text-ink-800">아직 편집 역사가 없어요</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">첫 번째 편집의 주인공이 되어 보세요. 모든 변경은 역사에 남아 언제든 되돌릴 수 있어요.</p>
              <button
                type="button"
                onClick={() => (editUnlocked ? router.push("/menu?status=needs") : requestUnlock())}
                className="mt-3 rounded-xl bg-ink-900 px-4 py-2 text-xs font-bold text-white active:scale-95"
              >
                {editUnlocked ? "✏️ 편집할 메뉴 고르기" : "🔒 PIN으로 편집 시작"}
              </button>
            </div>
          ) : (
            <ul className="space-y-2">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link
                    href={r.entityType === "menu" ? `/recipe/${r.entityId}` : r.entityId === "order" ? "/guide" : `/guide?tab=${r.entityId}`}
                    className="flex items-center gap-2.5 rounded-2xl px-1.5 py-1.5 transition hover:bg-ink-50"
                  >
                    <Avatar name={r.authorName} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink-900">{r.entityTitle}</p>
                      <p className="truncate text-[11px] font-semibold text-ink-500">
                        {r.authorName} · {r.action}
                        {r.photoCount > 0 ? ` · 📷 ${r.photoCount}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-ink-400">{relativeTime(r.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 기여자 명예의 전당 미리보기 */}
        <section className="rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold text-ink-900">🏆 기여자 명예의 전당</h2>
            <Link href="/contributors" className="text-xs font-bold text-brand-600">
              전체 보기 →
            </Link>
          </div>
          {contributors.length === 0 ? (
            <div className="rounded-2xl bg-gradient-to-br from-violet-50 to-brand-50 p-4 text-center">
              <p className="text-2xl" aria-hidden>
                🏆
              </p>
              <p className="mt-1 text-sm font-bold text-ink-800">아직 기여자가 없어요</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-500">
                PIN을 풀고 닉네임을 입력한 뒤 레시피·사진·가이드를 편집하면 자동으로 올라가요.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {contributors.slice(0, 3).map((c, i) => (
                <div key={c.name} className="flex items-center gap-3 rounded-2xl bg-ink-50/70 px-3 py-2.5">
                  <span className="w-5 shrink-0 text-center text-sm font-extrabold text-ink-400">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
                  <Avatar name={c.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-ink-900">{c.name}</p>
                    <p className="text-[11px] font-semibold text-ink-500">
                      편집 {c.edits} · 사진 {c.photoCount} · {c.badges[0] ?? "🌱 새싹 기여자"}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-semibold text-ink-400">{relativeTime(c.lastAt)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 숨김 아카이브 & 모드 안내 */}
      <section className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/menu?archive=1"
          className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60 transition hover:shadow-lg"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ink-100 text-xl">🗂</span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-ink-900">숨김 메뉴 · 미등록 레시피 {data.archive.length}개</p>
            <p className="text-xs text-ink-500">손님PC판매 X 품목과 노션 전용 레시피 보관함</p>
          </div>
        </Link>
        <div className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-card ring-1 ring-ink-100/60">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-xl">{data.mode === "supabase" ? "☁️" : "💾"}</span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-ink-900">{data.mode === "supabase" ? "Supabase 서버 저장 중" : "브라우저 저장 모드"}</p>
            <p className="text-xs leading-relaxed text-ink-500">
              {data.mode === "supabase"
                ? "모든 알바생이 같은 위키를 함께 편집해요."
                : "지금 편집은 이 기기의 브라우저(localStorage)에 저장돼요. Supabase 연결 시 모두와 공유돼요."}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
