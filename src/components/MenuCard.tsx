import Link from "next/link";
import { categoryEmoji, won } from "@/lib/format";
import type { MenuItem } from "@/lib/types";
import { ContributorChips } from "./ContributorChips";
import { Pill, StatusBadge } from "./StatusBadge";

export function MenuCard({
  menu,
  contributors = [],
}: {
  menu: MenuItem;
  contributors?: string[];
}) {
  const stepCount = menu.steps?.length ?? 0;
  const photoCount = (menu.steps || []).filter((s) => s.photo).length + (menu.thumb && !menu.thumb.startsWith("/images/menus") ? 1 : 0);
  return (
    <Link
      href={`/recipe/${menu.id}`}
      className="group flex gap-3 rounded-3xl bg-white p-3 shadow-card ring-1 ring-ink-100/60 transition hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.99]"
    >
      <div className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-2xl bg-ink-100 sm:h-24 sm:w-24">
        {menu.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={menu.thumb} alt={menu.name} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl opacity-60">{categoryEmoji(menu.category)}</div>
        )}
        {menu.cupGuide && (
          <span className="absolute bottom-1 right-1 rounded-full bg-white/90 px-1.5 py-0.5 text-[9px] font-bold text-brand-700 shadow-sm">🥤 기준선</span>
        )}
      </div>

      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug text-ink-900">{menu.name}</h3>
          <span className="shrink-0 pt-0.5 text-sm font-extrabold text-brand-600">{won(menu.price)}</span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-semibold text-ink-400">
            {categoryEmoji(menu.category)} {menu.category}
          </span>
          <StatusBadge status={menu.status} size="xs" />
          {menu.archived && <Pill tone="rose">숨김</Pill>}
          {menu.sideMenu && <Pill tone="blue">사이드 선택</Pill>}
        </div>

        {menu.summary && <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-500">{menu.summary}</p>}

        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {stepCount > 0 && (
            <span className="text-[11px] font-semibold text-ink-400">
              📋 {stepCount}단계{photoCount > 0 ? ` · 📷 ${photoCount}` : ""}
            </span>
          )}
          {menu.badges?.slice(0, 1).map((b) => (
            <span key={b} className="max-w-full truncate rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
              {b}
            </span>
          ))}
          <ContributorChips names={contributors} size="xs" label="기여" />
        </div>
      </div>
    </Link>
  );
}
