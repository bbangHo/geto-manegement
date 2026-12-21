/**
 * 1세대 포켓몬 151마리 데이터 (한국어 이름 · 타입 · 희귀도 · PokeAPI 스프라이트).
 * - 희귀도: common(일반) / rare(레어) / epic(에픽) / legendary(전설)
 * - 스프라이트: PokeAPI 공식 스프라이트 저장소 (일반 / 이로치 shiny/{id}.png)
 */

export type PokemonRarity = "common" | "rare" | "epic" | "legendary";

export interface PokemonInfo {
  id: number;
  name: string;
  types: string[];
  rarity: PokemonRarity;
}

export const RARITY_META: Record<
  PokemonRarity,
  {
    label: string;
    emoji: string;
    /** 기본 포획 확률(%) */
    catchRate: number;
    /** 스폰 가중치 */
    weight: number;
    badgeCls: string;
    ringCls: string;
    glowCls: string;
  }
> = {
  common: {
    label: "일반",
    emoji: "⚪",
    catchRate: 75,
    weight: 60,
    badgeCls: "bg-slate-100 text-slate-700 ring-slate-200",
    ringCls: "ring-slate-200",
    glowCls: "from-slate-50 to-white",
  },
  rare: {
    label: "레어",
    emoji: "🔵",
    catchRate: 55,
    weight: 28,
    badgeCls: "bg-sky-100 text-sky-700 ring-sky-200",
    ringCls: "ring-sky-300",
    glowCls: "from-sky-50 to-white",
  },
  epic: {
    label: "에픽",
    emoji: "🟣",
    catchRate: 38,
    weight: 10,
    badgeCls: "bg-violet-100 text-violet-700 ring-violet-200",
    ringCls: "ring-violet-300",
    glowCls: "from-violet-50 to-white",
  },
  legendary: {
    label: "전설",
    emoji: "🟡",
    catchRate: 22,
    weight: 2,
    badgeCls: "bg-amber-100 text-amber-800 ring-amber-300",
    ringCls: "ring-amber-400",
    glowCls: "from-amber-50 via-yellow-50 to-orange-50",
  },
};

/** 이로치 포획 확률 보정 (+10%p) 과 이로치 출현 확률 */
export const SHINY_CATCH_BONUS = 10;
export const SHINY_SPAWN_RATE = 0.03;
export const MAX_CATCH_RATE = 90;

export function catchRateFor(rarity: PokemonRarity, shiny: boolean): number {
  const base = RARITY_META[rarity].catchRate + (shiny ? SHINY_CATCH_BONUS : 0);
  return Math.min(MAX_CATCH_RATE, base);
}

export function spriteUrl(id: number, shiny = false): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${shiny ? "shiny/" : ""}${id}.png`;
}

/** 번호순 [한국어 이름, 타입(쉼표 구분)] — 1번 이상해씨 ~ 151번 뮤 */
const SPECIES: [string, string][] = [
  ["이상해씨", "풀,독"], // 1
  ["이상해풀", "풀,독"], // 2
  ["이상해꽃", "풀,독"], // 3
  ["파이리", "불꽃"], // 4
  ["리자드", "불꽃"], // 5
  ["리자몽", "불꽃,비행"], // 6
  ["꼬부기", "물"], // 7
  ["어니부기", "물"], // 8
  ["거북왕", "물"], // 9
  ["캐터피", "벌레"], // 10
  ["단데기", "벌레"], // 11
  ["버터플", "벌레,비행"], // 12
  ["뿔충이", "벌레,독"], // 13
  ["딱충이", "벌레,독"], // 14
  ["독침붕", "벌레,독"], // 15
  ["구구", "노말,비행"], // 16
  ["피죤", "노말,비행"], // 17
  ["피죤투", "노말,비행"], // 18
  ["꼬렛", "노말"], // 19
  ["레트라", "노말"], // 20
  ["깨비참", "노말,비행"], // 21
  ["깨비드릴조", "노말,비행"], // 22
  ["아보", "독"], // 23
  ["아보크", "독"], // 24
  ["피카츄", "전기"], // 25
  ["라이츄", "전기"], // 26
  ["모래두지", "땅"], // 27
  ["고지", "땅"], // 28
  ["니드런♀", "독"], // 29
  ["니드리나", "독"], // 30
  ["니드퀸", "독,땅"], // 31
  ["니드런♂", "독"], // 32
  ["니드리노", "독"], // 33
  ["니드킹", "독,땅"], // 34
  ["삐삐", "노말"], // 35
  ["픽시", "노말"], // 36
  ["식스테일", "불꽃"], // 37
  ["나인테일", "불꽃"], // 38
  ["푸린", "노말"], // 39
  ["푸크린", "노말"], // 40
  ["주뱃", "비행,독"], // 41
  ["골뱃", "비행,독"], // 42
  ["뚜벅쵸", "풀,독"], // 43
  ["냄새꼬", "풀,독"], // 44
  ["라플레시아", "풀,독"], // 45
  ["파라스", "벌레,풀"], // 46
  ["파라섹트", "벌레,풀"], // 47
  ["콘팡", "벌레,독"], // 48
  ["도나리", "벌레,독"], // 49
  ["디그다", "땅"], // 50
  ["닥트리오", "땅"], // 51
  ["나옹", "노말"], // 52
  ["페르시온", "노말"], // 53
  ["고라파덕", "물"], // 54
  ["골덕", "물"], // 55
  ["망키", "격투"], // 56
  ["성원숭", "격투"], // 57
  ["가디", "불꽃"], // 58
  ["윈디", "불꽃"], // 59
  ["발챙이", "물"], // 60
  ["슈륙챙이", "물"], // 61
  ["강챙이", "물,격투"], // 62
  ["캐이시", "에스퍼"], // 63
  ["윤겔라", "에스퍼"], // 64
  ["후딘", "에스퍼"], // 65
  ["알통몬", "격투"], // 66
  ["근육몬", "격투"], // 67
  ["괴력몬", "격투"], // 68
  ["모다피", "풀,독"], // 69
  ["우츠동", "풀,독"], // 70
  ["우츠보트", "풀,독"], // 71
  ["왕눈해", "물,독"], // 72
  ["독파리", "물,독"], // 73
  ["꼬마돌", "땅,바위"], // 74
  ["데구리", "땅,바위"], // 75
  ["딱구리", "땅,바위"], // 76
  ["포니타", "불꽃"], // 77
  ["날쌩마", "불꽃"], // 78
  ["야돈", "물,에스퍼"], // 79
  ["야도란", "물,에스퍼"], // 80
  ["코일", "전기,강철"], // 81
  ["레어코일", "전기,강철"], // 82
  ["파오리", "노말,비행"], // 83
  ["두두", "노말,비행"], // 84
  ["두트리오", "노말,비행"], // 85
  ["쥬쥬", "물"], // 86
  ["쥬레곤", "물,얼음"], // 87
  ["질퍽이", "독"], // 88
  ["질버독", "독"], // 89
  ["셀러", "물"], // 90
  ["파르셀", "물,얼음"], // 91
  ["고오스", "유령,독"], // 92
  ["고우스트", "유령,독"], // 93
  ["팬텀", "유령,독"], // 94
  ["롱스톤", "바위,땅"], // 95
  ["슬리프", "에스퍼"], // 96
  ["슬리퍼", "에스퍼"], // 97
  ["크랩", "물"], // 98
  ["킹크랩", "물"], // 99
  ["찌리리공", "전기"], // 100
  ["뒤집어쓰", "전기"], // 101
  ["아라리", "풀,에스퍼"], // 102
  ["나시", "풀,에스퍼"], // 103
  ["탕구리", "땅"], // 104
  ["텅구리", "땅"], // 105
  ["시라소몬", "격투"], // 106
  ["홍수몬", "격투"], // 107
  ["내루미", "노말"], // 108
  ["또가스", "독"], // 109
  ["또도가스", "독"], // 110
  ["뿔카노", "땅,바위"], // 111
  ["코뿌리", "땅,바위"], // 112
  ["럭키", "노말"], // 113
  ["덩쿠리", "풀"], // 114
  ["캥카", "노말"], // 115
  ["쏘드라", "물"], // 116
  ["시드라", "물"], // 117
  ["콘치", "물"], // 118
  ["왕콘치", "물"], // 119
  ["별가사리", "물"], // 120
  ["스타미", "물,에스퍼"], // 121
  ["마임맨", "에스퍼"], // 122
  ["스라크", "벌레,비행"], // 123
  ["루주라", "얼음,에스퍼"], // 124
  ["에레브", "전기"], // 125
  ["마그마", "불꽃"], // 126
  ["쁘사이저", "벌레"], // 127
  ["켄타로스", "노말"], // 128
  ["잉어킹", "물"], // 129
  ["갸라도스", "물,비행"], // 130
  ["라프라스", "물,얼음"], // 131
  ["메타몽", "노말"], // 132
  ["이브이", "노말"], // 133
  ["샤미드", "물"], // 134
  ["쥬피썬더", "전기"], // 135
  ["부스터", "불꽃"], // 136
  ["폴리곤", "노말"], // 137
  ["암나이트", "바위,물"], // 138
  ["암스타", "바위,물"], // 139
  ["투구", "바위,물"], // 140
  ["투구푸스", "바위,물"], // 141
  ["프테라", "바위,비행"], // 142
  ["잠만보", "노말"], // 143
  ["프리져", "얼음,비행"], // 144
  ["썬더", "전기,비행"], // 145
  ["파이어", "불꽃,비행"], // 146
  ["미뇽", "드래곤"], // 147
  ["신뇽", "드래곤"], // 148
  ["망나뇽", "드래곤,비행"], // 149
  ["뮤츠", "에스퍼"], // 150
  ["뮤", "에스퍼"], // 151
];

const LEGENDARY = new Set([144, 145, 146, 150, 151]);
const EPIC = new Set([3, 6, 9, 59, 65, 68, 94, 112, 123, 127, 130, 131, 134, 135, 136, 142, 143, 149]);
const RARE = new Set([
  2, 5, 8, 12, 15, 18, 22, 24, 26, 28, 31, 34, 36, 38, 40, 45, 47, 49, 51, 53, 55, 57, 62, 64, 67, 71, 73, 76, 78, 80,
  82, 85, 87, 89, 91, 93, 97, 99, 101, 103, 105, 107, 108, 110, 113, 115, 117, 119, 121, 122, 124, 125, 126, 128, 133,
  137, 139, 141, 148,
]);

function rarityOf(id: number): PokemonRarity {
  if (LEGENDARY.has(id)) return "legendary";
  if (EPIC.has(id)) return "epic";
  if (RARE.has(id)) return "rare";
  return "common";
}

export const POKEMON_LIST: PokemonInfo[] = SPECIES.map(([name, types], i) => ({
  id: i + 1,
  name,
  types: types.split(","),
  rarity: rarityOf(i + 1),
}));

const BY_ID = new Map<number, PokemonInfo>(POKEMON_LIST.map((p) => [p.id, p]));

export function getPokemon(id: number): PokemonInfo | undefined {
  return BY_ID.get(id);
}

export const POKEMON_TOTAL = POKEMON_LIST.length; // 151

/** 가중치 기반으로 야생 포켓몬 한 마리를 무작위 선택 */
export function pickRandomPokemon(rand: () => number = Math.random): PokemonInfo {
  const weights = POKEMON_LIST.map((p) => RARITY_META[p.rarity].weight);
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < POKEMON_LIST.length; i++) {
    r -= weights[i];
    if (r < 0) return POKEMON_LIST[i];
  }
  return POKEMON_LIST[0];
}

export function rollShiny(rand: () => number = Math.random): boolean {
  return rand() < SHINY_SPAWN_RATE;
}
