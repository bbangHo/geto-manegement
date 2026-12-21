export type MenuStatus = "full" | "packaged" | "needs";
export type WikiMode = "supabase" | "local";

export interface RecipeStep {
  id: string;
  text: string;
  photo?: string | null;
  tip?: string | null;
  timerSec?: number | null;
}

export interface MenuItem {
  id: string;
  productId: number | null;
  name: string;
  category: string;
  price: number | null;
  sideMenu: boolean;
  archived: boolean;
  archiveReason?: string | null;
  thumb: string | null;
  thumbSource?: string | null;
  status: MenuStatus;
  statusLabel: string;
  summary: string;
  badges: string[];
  cupGuide: boolean;
  ingredients: string[];
  steps: RecipeStep[];
  tips: string[];
  note?: string | null;
  authorName?: string | null;
  updatedAt?: string;
}

export interface Guideline {
  id: string;
  emoji: string;
  title: string;
  sortOrder: number;
  summary?: string | null;
  content: string;
  image?: string | null;
  imageCaption?: string | null;
  authorName?: string | null;
  updatedAt?: string;
}

export interface Revision {
  id: string;
  entityType: "menu" | "guideline" | "storage";
  entityId: string;
  entityTitle: string;
  action: string;
  authorName: string;
  photoCount: number;
  summary?: string | null;
  snapshot: unknown;
  createdAt: string;
}

export interface StoreInfo {
  name: string;
  title: string;
  tagline: string;
}

export interface WikiStats {
  activeMenus: number;
  excludedInactive: number;
  imageMatched: number;
  imageStats: { custom: number; default: number; food: number; none: number };
  statusStats: { full: number; packaged: number; needs: number };
  menusWithStepPhotos: number;
  guidelines: number;
  archive: { total: number; hiddenFromDb: number; notionOnly: number };
}

export interface WikiData {
  version: number;
  generatedAt?: string;
  store: StoreInfo;
  stats: WikiStats;
  menus: MenuItem[];
  archive: MenuItem[];
  guidelines: Guideline[];
  revisions: Revision[];
  mode: WikiMode;
}

export interface ContributorStats {
  name: string;
  edits: number;
  photoCount: number;
  menuEdits: number;
  guidelineEdits: number;
  storageEdits: number;
  entities: string[];
  firstAt: string;
  lastAt: string;
  badges: string[];
}

export const SYSTEM_AUTHORS = ["매장 기본 매뉴얼", "초기 매뉴얼", "시스템"];
