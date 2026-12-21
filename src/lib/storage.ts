export type StorageMode = "supabase" | "local";

export interface StorageZone {
  id: string;
  name: string;
  description?: string | null;
  imageUrl: string;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface StoragePin {
  id: string;
  zoneId: string;
  label: string;
  memo?: string | null;
  /** 사진 기준 가로 위치 (0~100%) */
  x: number;
  /** 사진 기준 세로 위치 (0~100%) */
  y: number;
  color: string;
  updatedAt: string;
  updatedBy: string;
  createdAt?: string;
  createdBy?: string;
}

export interface StorageData {
  mode: StorageMode;
  zones: StorageZone[];
  pins: StoragePin[];
}

export interface StoragePinColor {
  key: string;
  label: string;
  bg: string;
  soft: string;
  ring: string;
  dot: string;
}

export const STORAGE_COLORS: StoragePinColor[] = [
  {
    key: "orange",
    label: "주황",
    bg: "bg-orange-500",
    soft: "bg-orange-50 text-orange-700 ring-orange-200",
    ring: "ring-orange-300",
    dot: "bg-orange-500",
  },
  {
    key: "rose",
    label: "분홍",
    bg: "bg-rose-500",
    soft: "bg-rose-50 text-rose-700 ring-rose-200",
    ring: "ring-rose-300",
    dot: "bg-rose-500",
  },
  {
    key: "amber",
    label: "노랑",
    bg: "bg-amber-500",
    soft: "bg-amber-50 text-amber-700 ring-amber-200",
    ring: "ring-amber-300",
    dot: "bg-amber-500",
  },
  {
    key: "emerald",
    label: "초록",
    bg: "bg-emerald-500",
    soft: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    ring: "ring-emerald-300",
    dot: "bg-emerald-500",
  },
  {
    key: "sky",
    label: "하늘",
    bg: "bg-sky-500",
    soft: "bg-sky-50 text-sky-700 ring-sky-200",
    ring: "ring-sky-300",
    dot: "bg-sky-500",
  },
  {
    key: "violet",
    label: "보라",
    bg: "bg-violet-500",
    soft: "bg-violet-50 text-violet-700 ring-violet-200",
    ring: "ring-violet-300",
    dot: "bg-violet-500",
  },
];

export const DEFAULT_PIN_COLOR = "orange";

export function pinColor(color: string | null | undefined): StoragePinColor {
  return STORAGE_COLORS.find((c) => c.key === color) ?? STORAGE_COLORS[0];
}

export function nextPinColor(index: number): string {
  return STORAGE_COLORS[index % STORAGE_COLORS.length].key;
}

export function clampPercent(n: number): number {
  if (!Number.isFinite(n)) return 50;
  return Math.min(100, Math.max(0, Math.round(n * 10) / 10));
}

/** "2026-12-21 16:16" 형식 */
export function storageAbsoluteTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 방금 전 / N분 전 / N시간 전 / N일 전 */
export function storageRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const abs = Math.max(0, Date.now() - t);
  const min = 60 * 1000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (abs < min) return "방금 전";
  if (abs < hour) return `${Math.floor(abs / min)}분 전`;
  if (abs < day) return `${Math.floor(abs / hour)}시간 전`;
  return `${Math.floor(abs / day)}일 전`;
}

export function normalizeStorageText(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "");
}

const ZONE_EMOJI_BY_ID: Record<string, string> = {
  "water-purifier-fridge": "❄️",
  "kitchen-fridge": "🧊",
  "drink-fridge": "🥤",
  "zone-ramen-cooker": "🍜",
  "zone-kitchen-upper-shelf": "🍲",
  "zone-microwave-shelf": "🌶️",
  "zone-window-seasoning": "🧂",
  "zone-kitchen-lower-cabinet": "🗄️",
  "zone-choco-seasoning": "🍫",
  "zone-coffee-straw": "☕",
};

/** 구역별 고유 이모지 — 기본 제공 구역은 고정, 사용자가 추가한 구역은 이름으로 추정하고 없으면 📍 */
export function storageZoneEmoji(zone: Pick<StorageZone, "id" | "name"> | null | undefined): string {
  if (!zone) return "📍";
  if (ZONE_EMOJI_BY_ID[zone.id]) return ZONE_EMOJI_BY_ID[zone.id];
  const n = `${zone.id} ${zone.name}`;
  if (n.includes("조리기") || n.includes("라면")) return "🍜";
  if (n.includes("음료")) return "🥤";
  if (n.includes("커피") || n.includes("빨대")) return "☕";
  if (n.includes("초코") || n.includes("시즈닝")) return "🍫";
  if (n.includes("전자레인지")) return "🌶️";
  if (n.includes("창가") || n.includes("조미료")) return "🧂";
  if (n.includes("수납장")) return "🗄️";
  if (n.includes("선반")) return "🍲";
  if (n.includes("정수기")) return "❄️";
  if (n.includes("냉장고")) return "🧊";
  return "📍";
}
