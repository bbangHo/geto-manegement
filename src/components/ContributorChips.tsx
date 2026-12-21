import { Avatar } from "./Avatar";

export function ContributorChips({
  names,
  size = "sm",
  label = "기여",
  emptyText,
}: {
  names: string[];
  size?: "xs" | "sm";
  label?: string;
  emptyText?: string;
}) {
  if (names.length === 0) {
    if (!emptyText) return null;
    return <span className="text-[11px] text-ink-400">{emptyText}</span>;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-ink-500">✏️ {label}:</span>
      <div className="flex items-center -space-x-1.5">
        {names.slice(0, 4).map((n) => (
          <Avatar key={n} name={n} size={size === "xs" ? "xs" : "sm"} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {names.slice(0, 3).map((n) => (
          <span
            key={n}
            className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-700"
          >
            {n}
          </span>
        ))}
        {names.length > 3 && (
          <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-500">
            +{names.length - 3}
          </span>
        )}
      </div>
    </div>
  );
}
