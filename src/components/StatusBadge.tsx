import type { MenuStatus } from "@/lib/types";

export function StatusBadge({ status, label, size = "sm" }: { status: MenuStatus; label?: string; size?: "xs" | "sm" | "md" }) {
  const styles: Record<MenuStatus, string> = {
    full: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    packaged: "bg-slate-100 text-slate-600 ring-slate-200",
    needs: "bg-amber-50 text-amber-700 ring-amber-200",
  };
  const icons: Record<MenuStatus, string> = { full: "✅", packaged: "📦", needs: "✏️" };
  const defaultLabels: Record<MenuStatus, string> = {
    full: "정식 레시피",
    packaged: "완제품 / 기본조리",
    needs: "레시피 작성 필요",
  };
  const sz = size === "xs" ? "px-1.5 py-0.5 text-[10px]" : size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-semibold ring-1 ring-inset whitespace-nowrap ${styles[status]} ${sz}`}>
      <span aria-hidden>{icons[status]}</span>
      {label ?? defaultLabels[status]}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "brand" | "blue" | "rose" | "violet" }) {
  const tones: Record<string, string> = {
    neutral: "bg-ink-100 text-ink-600",
    brand: "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200",
    blue: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200",
    rose: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
    violet: "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}
