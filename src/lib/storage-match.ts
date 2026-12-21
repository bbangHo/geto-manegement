import type { StoragePin, StorageZone } from "./storage";
import type { MenuItem } from "./types";

export interface RecipePinMatch {
  pin: StoragePin;
  zone: StorageZone;
  /** 칩에 표시할 매칭 이유(재료/메뉴 키워드) */
  reason: string;
  score: number;
}

/** 비교용 정규화: 소문자, 공백·문장부호 제거 */
export function matchNorm(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, "")
    .replace(/[()[\]{}<>·・,，./\\'"`~!?%+&_\-—–:;|]/g, "");
}

type PinRule = {
  /** 정규화된 핀 라벨에 이 조각이 포함되면 이 규칙을 사용 */
  labelIncludes: string;
  keywords: string[];
  exclude?: string[];
  /** 핫도그 메뉴(이름·카테고리)에서 자동으로 함께 쓰이는 도구 핀 */
  hotdog?: boolean;
};

/**
 * 핀 라벨 기반 매칭 규칙.
 * - 라벨을 그대로 부분문자열로 비교하면 "깨"/"파"/"치킨" 같은 짧은 토큰이
 *   엉뚱한 메뉴에 걸리므로, 핀별로 실제 레시피에 등장하는 표현만 키워드로 둔다.
 * - 여기에 없는(새로 추가된) 핀은 라벨 토큰(괄호 제거·2글자 이상)으로 자동 매칭한다.
 */
const PIN_RULES: PinRule[] = [
  // ── 정수기 옆 냉장고 ────────────────────────────────────────────────
  { labelIncludes: "마약핫도그", keywords: ["마약핫도그"] },
  { labelIncludes: "소떡소떡", keywords: ["소떡소떡", "소떡소스"] },
  {
    labelIncludes: "치킨류",
    keywords: ["치킨"],
    exclude: ["치킨까스", "치킨커리", "치킨카레", "치킨볶음밥"],
  },
  {
    labelIncludes: "후라이드딹꼬지",
    keywords: ["순살후라이드", "후라이드닭꼬지", "닭꼬지", "케네디소세지"],
  },
  { labelIncludes: "케네디소세지", keywords: ["케네디소세지"] },
  { labelIncludes: "왕돈까스", keywords: ["돈까스"] },
  {
    labelIncludes: "직접만든닭갈비덮밥",
    keywords: ["직접만든닭갈비덮밥", "통큰닭갈비덮밥", "치킨까스"],
  },
  {
    labelIncludes: "볶음밥새우",
    keywords: [
      "새우볶음밥",
      "낙지볶음밥",
      "잡채볶음밥",
      "치킨카레볶음밥",
      "카레볶음밥",
      "인도식카레",
      "인도치킨커리",
    ],
  },
  { labelIncludes: "대패", keywords: ["대패", "대패삼겹", "대패삼겹살"], exclude: ["대패삼겹살대신"] },
  { labelIncludes: "쫄면", keywords: ["쫄면"] },
  { labelIncludes: "고기만두", keywords: ["고기만두"] },
  {
    labelIncludes: "석쇠불고기",
    keywords: ["석쇠불고기", "석쇠매콤바베큐", "석쇠바베큐", "간장닭갈비", "매콤닭갈비"],
  },
  { labelIncludes: "닭강정", keywords: ["닭강정"] },
  { labelIncludes: "팝콘치킨", keywords: ["팝콘치킨"] },
  { labelIncludes: "제육", keywords: ["제육"] },
  { labelIncludes: "비비고만두", keywords: ["비비고만두", "비비고왕교자", "비비고교자"] },
  { labelIncludes: "김치짜글이", keywords: ["김치짜글이", "짜글이", "치즈불닭"] },
  { labelIncludes: "모짜렐라찰도그", keywords: ["모짜렐라찰도그", "감자핫도그"] },

  // ── 주방 냉장고 ─────────────────────────────────────────────────────
  { labelIncludes: "볶음김치", keywords: ["볶음김치"] },
  { labelIncludes: "계란", keywords: ["계란"] },
  { labelIncludes: "송송썬대파", keywords: ["송송썬대파", "파썬거", "대파"] },
  { labelIncludes: "식빵", keywords: ["식빵", "계란치즈토스트"] },
  { labelIncludes: "치즈", keywords: ["치즈"], exclude: ["치즈스틱"] },
  { labelIncludes: "양배추", keywords: ["양배추"] },
  { labelIncludes: "어묵", keywords: ["어묵"] },
  {
    labelIncludes: "숯불양념",
    keywords: ["숯불양념", "석쇠불고기", "석쇠매콤바베큐", "석쇠바베큐"],
  },
  {
    labelIncludes: "마요종류소스",
    keywords: ["갈릭소스", "갈릭마요", "명란마요", "스리라차"],
  },
  { labelIncludes: "머스타드", keywords: ["머스타드"] },
  { labelIncludes: "케찹", keywords: ["케찹"] },
  // 실제 간장(주방 냉장고 2층)은 라벨이 같아 zone으로 구분한다.
  { labelIncludes: "간장", keywords: ["간장"], exclude: ["간장닭갈비"] }, // 창가 간장은 ruleFor에서 맛간장 제외
  { labelIncludes: "양념소스통", keywords: ["양념소스", "양념장", "제육소스"] },
  { labelIncludes: "데리야끼", keywords: ["데리야끼"] },
  {
    labelIncludes: "마요소스",
    keywords: ["마요소스", "마요네즈", "마요덮밥", "참치마요", "치킨마요", "스팸마요", "까스마요", "돈까스마요"],
    exclude: ["명란마요"],
  },
  { labelIncludes: "김치볶음밥소스", keywords: ["김치볶음밥소스", "김치짜글이"] },
  { labelIncludes: "양파다진것", keywords: ["양파"] },
  { labelIncludes: "상추채", keywords: ["상추채", "상추", "계란치즈토스트"] },
  { labelIncludes: "핫도그빵", keywords: ["핫도그빵", "핫도그번"], hotdog: true },
  {
    labelIncludes: "김치",
    keywords: ["김치"],
    exclude: ["볶음김치", "김치볶음밥", "김치짜글이", "김치덮밥", "무우편김치"],
  },
  { labelIncludes: "단무지", keywords: ["단무지"] },
  { labelIncludes: "쌈장", keywords: ["쌈장"] },

  // ── 음료 냉장고 ─────────────────────────────────────────────────────
  { labelIncludes: "우유1l", keywords: ["우유"] },
  { labelIncludes: "칠성사이다", keywords: ["사이다", "몬스터", "칠성사이다"] },
  { labelIncludes: "제육재료", keywords: ["제육", "제육고기"] },
  { labelIncludes: "아이스티", keywords: ["아이스티", "파우치"] },

  // ── 라면 조리기 버튼 ────────────────────────────────────────────────
  { labelIncludes: "라볶이", keywords: ["쫄면", "라볶이"] },
  { labelIncludes: "데움", keywords: ["쫄면", "데움"] },
  { labelIncludes: "조리시작", keywords: [] },
  { labelIncludes: "물량추가", keywords: [] },
  { labelIncludes: "시간추가", keywords: [] },
  { labelIncludes: "라면기본", keywords: [] },
  { labelIncludes: "짜장볶음면", keywords: ["짜장볶음면"] },
  { labelIncludes: "짬뽕면", keywords: ["짬뽕면"] },
  { labelIncludes: "떡볶이", keywords: ["떡볶이"] },

  // ── 주방 위 선반 (우동) ─────────────────────────────────────────────
  { labelIncludes: "혼다시", keywords: ["혼다시"] },
  { labelIncludes: "우동다시", keywords: ["우동다시"] },
  { labelIncludes: "맛술", keywords: ["맛술"] },

  // ── 전자레인지 & 양념 선반 ──────────────────────────────────────────
  { labelIncludes: "핫도그1회용접시", keywords: [], hotdog: true },
  { labelIncludes: "갈릭후레이크", keywords: ["갈릭후레이크", "갈릭파우더"] },
  { labelIncludes: "우동건더기", keywords: ["우동건더기"] },
  {
    labelIncludes: "깨",
    keywords: ["깨소금", "깨또는후리가케", "깨"],
    exclude: ["참깨라면"],
  },
  { labelIncludes: "고춧가루", keywords: ["고춧가루"] },
  { labelIncludes: "양파후레이크", keywords: ["양파후레이크", "어니언후레이크", "어니언핫도그"] },
  { labelIncludes: "겨자", keywords: ["겨자"] },
  { labelIncludes: "설탕", keywords: ["설탕"] },

  // ── 창가 조미료 선반 ────────────────────────────────────────────────
  { labelIncludes: "참기름", keywords: ["참기름"] },
  { labelIncludes: "후추", keywords: ["후추"] },
  { labelIncludes: "핫도그데우는컵", keywords: [], hotdog: true },

  // ── 조리대 아래 수납장 ──────────────────────────────────────────────
  { labelIncludes: "식용유", keywords: ["식용유"] },
  { labelIncludes: "라면밥그릇", keywords: ["라면그릇", "밥그릇"] },
  { labelIncludes: "참치캔", keywords: ["참치"] },
  { labelIncludes: "그릇종류", keywords: ["볼그릇"] },
  { labelIncludes: "시즈닝쉐이킹봉투", keywords: ["시즈닝", "뿌링클가루"] },
  { labelIncludes: "후리가케", keywords: ["후리가케", "참치마요"] },
  { labelIncludes: "후라이팬", keywords: ["후라이팬"] },

  // ── 초코소스 · 시즈닝 선반 ──────────────────────────────────────────
  { labelIncludes: "시즈닝가루통", keywords: ["시즈닝", "뿌링클가루"] },
  { labelIncludes: "아이스초코펌프통", keywords: ["아이스초코", "초콜릿소스", "초코소스"] },

  // ── 커피 원두 · 빨대 수납장 ─────────────────────────────────────────
  { labelIncludes: "커피원두", keywords: ["커피원두", "원두"] },
  { labelIncludes: "빨대", keywords: ["빨대여분", "여분빨대"] },
];

function stripParens(label: string): { core: string; parens: string[] } {
  const parens: string[] = [];
  const core = label.replace(/[(\[]([^)\]]*)[)\]]/g, (_all, inner: string) => {
    parens.push(inner);
    return " ";
  });
  return { core, parens };
}

/** 규칙이 없을 때 쓰는 기본 키워드: 괄호 안팎을 /·쉼표로 나눈 2글자 이상 토큰 */
function defaultKeywords(label: string): string[] {
  const { core, parens } = stripParens(label);
  const chunks = [core, ...parens]
    .flatMap((s) => s.split(/[/·,]/))
    .map((s) => matchNorm(s))
    .filter((s) => s.length >= 2);
  return Array.from(new Set(chunks));
}

function ruleFor(label: string, zone: StorageZone): PinRule | null {
  const normLabel = matchNorm(label);
  // 긴 라벨 조각을 먼저 검사해 "치즈"가 "치즈스틱"에 먼저 걸리는 일을 피한다.
  for (const rule of PIN_RULES) {
    if (normLabel.includes(rule.labelIncludes)) {
      // 같은 라벨의 간장 핀이 주방 냉장고·창가(간장·참기름·설탕) 두 곳에 있다.
      // 창가 간장은 '맛간장'(주방 냉장고 보관) 표기를 간장으로 오인하지 않게 막는다.
      if (
        rule.labelIncludes === "간장" &&
        (zone.id === "zone-window-seasoning" || zone.name.includes("창가") || zone.name.includes("참기름"))
      ) {
        return { ...rule, exclude: [...(rule.exclude ?? []), "맛간장"] };
      }
      return rule;
    }
  }
  return null;
}

/** 메뉴와 저장 위치 핀을 매칭한다. */
export function matchRecipeStoragePins(
  menu: MenuItem,
  zones: StorageZone[],
  pins: StoragePin[],
): RecipePinMatch[] {
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const zoneOrder = new Map(zones.map((z, i) => [z.id, z.sortOrder ?? i]));

  const cleanOptional = (text: string) =>
    text
      .replace(/\([^)]*손님\s*요청[^)]*\)/g, " ")
      .replace(/(?:단무지|김치)(?:\s*[·,]?\s*(?:단무지|김치))*\s*X/g, " ")
      .split(/(?<=[.!?])\s+|\n+/)
      .filter((s) => !/손님\s*요청/.test(s))
      .join(" ");

  const parts: string[] = [menu.name, menu.summary ?? ""];
  for (const ing of menu.ingredients ?? []) {
    // 손님 요청 시에만 제공하는 선택 재료는 기본 매칭에서 제외
    if (/손님\s*요청/.test(ing)) continue;
    parts.push(ing);
  }
  for (const step of menu.steps ?? []) {
    if (step.text) parts.push(cleanOptional(step.text));
    if (step.tip) parts.push(cleanOptional(step.tip));
  }
  const haystack = matchNorm(parts.join(" "));
  const isHotdog =
    menu.name.includes("핫도그") || menu.name.includes("찰도그") || menu.category === "핫도그";

  const matches: RecipePinMatch[] = [];
  for (const pin of pins) {
    const zone = zoneById.get(pin.zoneId);
    if (!zone) continue;
    const rule = ruleFor(pin.label, zone);
    const keywords = rule ? rule.keywords : defaultKeywords(pin.label);
    if (keywords.length === 0 && !(rule?.hotdog && isHotdog)) continue;
    if (rule?.exclude?.some((ex) => haystack.includes(ex))) continue;

    let hit: string | null = null;
    let score = 0;
    for (const kw of keywords) {
      if (kw.length < 2 && !["깨"].includes(kw)) continue;
      if (haystack.includes(kw)) {
        const s = kw.length + 1;
        if (s > score) {
          score = s;
          hit = kw;
        }
      }
    }
    if (!hit && rule?.hotdog && isHotdog) {
      hit = "핫도그 메뉴";
      score = 1;
    }
    if (!hit) continue;
    matches.push({ pin, zone, reason: hit, score });
  }

  matches.sort((a, b) => {
    const za = zoneOrder.get(a.zone.id) ?? 999;
    const zb = zoneOrder.get(b.zone.id) ?? 999;
    if (za !== zb) return za - zb;
    if (a.pin.y !== b.pin.y) return a.pin.y - b.pin.y;
    if (a.pin.x !== b.pin.x) return a.pin.x - b.pin.x;
    return a.pin.id.localeCompare(b.pin.id);
  });
  return matches;
}

/** 특정 핀(재료)을 사용하는 활성 메뉴 목록을 찾는다 (재료 지도 → 레시피 이동용). */
export function matchMenusForStoragePin(
  pin: StoragePin,
  zone: StorageZone | undefined,
  menus: MenuItem[],
): MenuItem[] {
  if (!zone) return [];
  const list: MenuItem[] = [];
  for (const menu of menus) {
    if (menu.archived) continue;
    if (matchRecipeStoragePins(menu, [zone], [pin]).length > 0) {
      list.push(menu);
    }
  }
  return list;
}
