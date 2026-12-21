export function won(price: number | null | undefined): string {
  if (price == null) return "";
  if (price === 0) return "0원";
  return `${price.toLocaleString("ko-KR")}원`;
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const min = 60 * 1000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (abs < min) return "방금 전";
  if (abs < hour) return `${Math.round(abs / min)}분 전`;
  if (abs < day) return `${Math.round(abs / hour)}시간 전`;
  if (abs < day * 7) return `${Math.round(abs / day)}일 전`;
  const d = new Date(t);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function fullTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const CATEGORY_EMOJI: Record<string, string> = {
  음료수: "🥤",
  식사류: "🍚",
  라면: "🍜",
  간식: "🍟",
  핫도그: "🌭",
  세트메뉴: "🍱",
  토핑: "🥗",
  반찬: "🥬",
  "신메뉴.이벤트": "✨",
};

export function categoryEmoji(cat: string): string {
  return CATEGORY_EMOJI[cat] ?? "🍽️";
}

export function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "");
}
