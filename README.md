# 🎮 게토(GETO) 피시방 매니지먼트 서비스

게토(GETO) 피시방 운영을 돕는 **모바일 퍼스트 웹 서비스**입니다. 첫 모듈로 **알바 가이드 & 레시피 위키**를 담았습니다.
휴대폰 브라우저에서 열어 바로 쓰는 나무위키식 매장 위키로, 156개 판매 메뉴(손님PC판매 `O`)의 레시피·단계 사진·업무 가이드라인을 담고 있으며,
앞으로 매장 운영 전반(근무·재고·매출 등)을 다루는 매니지먼트 서비스로 모듈을 넓혀 갈 수 있도록 구성했습니다.

- **프레임워크**: Next.js 15 (App Router, TypeScript) + Tailwind CSS
- **데이터**: Supabase Postgres + Storage (환경변수가 없으면 시드 JSON + `localStorage` 폴백)
- **배포**: Vercel (`vercel.json` → `"regions": ["icn1"]` 서울 리전)
- **편집 보호**: 매장 공용 PIN (기본값 `7777`, 서버 API 세션 쿠키로 검증)

---

## 1. 주요 기능

| 기능 | 설명 |
| --- | --- |
| 🏠 **홈** | 히어로 검색, 핵심 통계, 음료 기준선 배너, 카테고리 바로가기, 최근 편집, 명예의 전당 미리보기 |
| 📖 **레시피 (156개)** | 상단 고정(sticky) 검색바, 카테고리/상태 필터, 사진 카드 목록, 숨김 아카이브(17개) 토글 |
| 🍜 **레시피 상세** | 대표 사진, 상태 배지, 재료 칩, 단계별 사진·팁·타이머, **▶ 단계별 모드**(터치/스와이프), 기여자 칩, 문서 역사 |
| 📋 **가이드라인** | 업무 우선순위·주의사항·야간 마감·재료/밥짓기·음료 기준선·타임별 업무·기기 사용법·FAQ (탭 추가/수정/순서/삭제 가능) |
| ✏️ **위키 편집** | PIN `7777` 잠금 해제 → 닉네임 입력(1회, `localStorage` 기억) → 레시피·단계 사진·가이드라인 편집 |
| 🕘 **편집 역사** | 모든 저장이 `revisions`에 스냅샷으로 기록, 문서별 역사 필터, **이 시점으로 되돌리기** |
| 🏆 **기여자 명예의 전당** | 닉네임 기준 편집 수·사진 수·뱃지(`레시피 마스터`, `사진 장인`, `가이드 수호자`, `새싹 기여자`, `최다 편집`), 각 문서의 기여자 칩 |
| 📷 **사진 업로드** | 모바일에서 `📷 사진 추가 (촬영)` / `🖼 앨범에서 선택` → 클라이언트 압축 → Supabase Storage 업로드 (로컬 모드에서는 data URL) |
| 🗂 **숨김 아카이브** | 손님PC판매 `X` 13개 + 노션에만 있는 레시피 4개 (일반 156개 목록과 분리) |

### 편집 잠금 / 기여자 흐름

1. 우측 상단 **🔒 편집** → 매장 공용 PIN(`7777`) 입력 → 서버(`/api/auth/verify-pin`)가 검증하고 12시간 세션 쿠키 발급
2. 닉네임이 없으면 **닉네임을 한 번** 입력 (예: `민수`) → `localStorage`에 기억되어 다음부터는 PIN만 입력
3. 레시피·사진·가이드라인을 저장하면 `revisions`에 `author_name`, `photo_count`, `snapshot`이 기록됨
4. 레시피/가이드 상단에 `✏️ 기여: 지수 · 민수` 칩이, **🏆 기여자** 탭에 이니셜 아바타·편집 수·사진 수·뱃지가 표시됨
5. 역사 탭에서 언제든 이전 스냅샷으로 **되돌리기** 가능

---

## 2. 데이터 요약

`scripts/build_seed.py`가 매장 원본 자료(상품목록 DB, 매장 사진, 노션 문서)에서 생성한 결과입니다.

| 항목 | 수치 |
| --- | --- |
| 활성 메뉴 (`손님PC판매 == 'O'`) | **156개** (9개 카테고리) |
| 제외된 숨김 메뉴 (`X`) | 13개 (활성 목록에서 제외 → 숨김 아카이브에만 표시) |
| 노션 전용 레시피 (DB 미등록) | 4개 (꼬막 비빔밥, 메밀소바, 냉우동+새우, 곰탕) |
| 이미지 매칭 | **155 / 156** — 커스텀 28 · 기본(CmdtImg) 122 · food 보완 5 · 미매칭 1(`반찬 X`, 반찬 없음 옵션) |
| 정식 레시피 (`full`) | 45개 |
| 완제품 / 기본조리 (`packaged`) | 52개 (캔·병 음료, 과자, 봉지라면, 소스·토핑) |
| 레시피 작성 필요 (`needs`) | 59개 (초안 단계가 있는 메뉴 포함 — 위키에서 확인·확정) |
| 단계 사진이 있는 메뉴 | 9개 (노션 사진 11장 + 커스텀 사진 활용) |
| 가이드라인 탭 | 8개 |
| 노션 이미지 | 12장 전부 사용 (`image.png` → 신버전 투명컵 기준선 1·2·3) |

### 이미지 매칭 규칙

1. `img_custom/`의 커스텀 사진을 상품명 기준으로 **우선 매칭** (28개)
2. 없으면 `img_default/CmdtImg/{상품번호}_{타임스탬프}.jpg` 매칭 (122개)
3. 그래도 없으면 `img_default/food/`에서 보완 (5개: 코카콜라·레쓰비·계란후라이·밀키스·펩시)
4. `반찬 X`는 반찬이 없는 옵션이라 일부러 이미지 없음(placeholder)
- 모든 이미지는 웹용으로 리사이즈·JPEG 압축해 `public/images/`에 저장 (원본 4MB대 사진 → 수십 KB)

### 레시피 통일 기준 (구버전 → 신버전)

- **음료 계량**: 신버전 투명컵 기준선 **기준 1(얼음 가득) · 기준 2 · 기준 3(물 50%)** 로 통일. `image.png`를 음료 가이드와 17개 음료 레시피에 표시.
  - vFlat의 구버전 `16온스컵 점선 / 전용컵` 표기를 쓰는 **달달구리아이스초코 · 미숫가루라떼 · 콜드아샷추 · 불빅몬** (+1리터 버전)에는 `신버전 기준선(1·2·3) 확인 후 위키 수정 권장` 배지 부착
- **대패삼겹김치찌개 / 참치김치찌개**: 김치 **작은 국자 기준 한 국자**, 고춧가루 **한 숟갈**(꽂혀있는 숟가락 기준), 다시다 **한 숟갈**(꽂혀있는 숟가락 기준), 후추 톡톡 → 라볶이 조리시작 → 물 2번 버림 → 데움 1번 더 → 밥+계란후라이
- **직접만든 닭갈비 덮밥**: 노션 기준(렌지 3분, 큰 후라이팬 강불→중불 6분 타이머, 파채, 밥에 맛간장 3바퀴, 깨) + **야채(양파·양배추)는 고기와 같이 넣기**
- **쫄면 / 쫄돈까스 / 만두 쫄면 세트**: **양념장 3숟갈**, 라면조리+시작 총 2번 끓이기, 넘치면 찬물, 찬물 헹굼, 양배추+상추 한 줌씩+참기름 1숟갈. 돈까스 세트는 등심 5분 튀김 + 납작 그릇 밥 한 스쿱 + 깨소금, **만두 세트는 밥 X**
- **물냉면**: 바깥 냉동고 아래 2번째 칸 냉육수(전자레인지 2분) → 면(라면 조리와 동일 후 찬물 헹굼) → 은색 큰 그릇에 육수 → 면 → 채썬 쌈무/무절임(`무우편김치`) → 냉면장 1숟갈 → 겨자 따로
- **주먹밥 대패삼겹 비빔면**: 대패 전자레인지 1분, 주먹밥(냉장고 상추 + 주먹밥용 소스 + 양파 5숟·참치 2캔·후추 5번·설탕 4숟(베라 숟가락)), 고기 굽고 비빔면
- **통삼겹 김치덮밥**: 전자레인지 1분 → 통삼겹 기계 식용유·후추 250°C 10분 → 볶음김치|고기|김 → 마늘데리야끼 소스
- **vFlat p4 야간 메모(타르코프 등)**: 지침대로 전부 제외

> 위 통일 레시피 중 현재 DB에서 `손님PC판매 X`로 숨김 처리된 메뉴(김치찌개 2종·물냉면·돈까스+냉면·직접만든 통큰닭갈비덮밥)는
> 활성 156개 목록에서 빼고 **숨김 아카이브**에만 보관했습니다 (`/menu?archive=1`). 노션 전용 레시피 4개도 같은 아카이브에 있습니다.

---

## 3. 로컬 실행

```bash
npm install
npm run dev        # http://localhost:3000
# 또는
npm run build && npm run start
```

- Supabase 환경변수(`.env.local`)를 설정하지 않아도 **시드 JSON + 브라우저 localStorage 폴백**으로 바로 동작합니다.
  - 편집 내용·기여 기록은 그 브라우저에만 저장됩니다.
- 편집 잠금 해제 PIN 기본값: `7777` (`STORE_EDIT_PIN`으로 변경 가능)

---

## 4. Supabase 연결 (모든 알바생이 같은 위키 공유)

1. [supabase.com](https://supabase.com)에서 새 프로젝트 생성 (리전: 서울 `ap-northeast-2` 권장)
2. **SQL Editor**에 `supabase/schema.sql` 전체를 붙여넣고 실행
   - `menus`, `guidelines`, `revisions`, `store_settings` 테이블 + RLS(읽기 공개, 쓰기는 서버 service_role만)
   - `verify_store_pin(p_pin)` RPC (초기 PIN `7777`의 SHA-256 해시 저장)
   - `menu-images` Storage 버킷(공개 읽기, 8MB, 이미지 MIME 제한)
   - `contributor_stats` 뷰 (기여자 집계)
3. **Project Settings → API**에서 값 복사 → `.env.local` 작성 (`.env.example` 참고)

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   SUPABASE_SERVICE_ROLE_KEY=eyJ...   # 서버 전용! NEXT_PUBLIC_ 금지
   STORE_EDIT_PIN=7777                 # (선택) PIN을 바꿀 경우 SQL의 해시도 함께 변경
   WIKI_SESSION_SECRET=아무_긴_랜덤문자열
   ```

4. 시드 데이터 업로드

   ```bash
   npm run seed:supabase
   ```

   → `menus` 173개(활성 156 + 아카이브 17), `guidelines` 8개 업로드.
5. 앱을 다시 시작하면 홈 하단 표시가 **☁️ Supabase 서버 저장 중**으로 바뀌고,
   편집 저장·사진 업로드·역사·기여자가 Supabase에 기록됩니다.

### PIN 검증 흐름

- `/api/auth/verify-pin` → Supabase가 설정되어 있으면 `verify_store_pin(pin)` RPC, 아니면 서버 환경변수 `STORE_EDIT_PIN`(기본 `7777`)와 비교
- 성공 시 `HttpOnly` + `SameSite=Lax` + (HTTPS에서) `Secure` 세션 쿠키 발급 (12시간, HMAC 서명)
- `/api/wiki`(저장/삭제/순서/되돌리기)와 `/api/upload`는 쿠키 검증 후 `SUPABASE_SERVICE_ROLE_KEY`로만 쓰기 수행
- RLS에는 anon 쓰기 정책이 없으므로 anon 키만으로는 데이터를 바꿀 수 없습니다

---

## 5. Vercel 배포 (icn1 서울 리전)

`vercel.json`에 `"regions": ["icn1"]`이 설정되어 있어 별도 설정 없이 서울 리전에 배포됩니다. (Netlify 전용 플러그인 없음)

1. GitHub 저장소를 Vercel에 연결 (Import Project)
2. **Environment Variables**에 `.env.local`과 같은 값 입력
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WIKI_SESSION_SECRET`, (선택) `STORE_EDIT_PIN`
3. Deploy — 프레임워크 자동 감지(Next.js), 빌드 명령 `next build`, 리전 `icn1`
4. 배포된 URL을 알바생들과 공유 (휴대폰 홈 화면에 "홈 화면에 추가"하면 앱처럼 사용 가능)

CLI로 배포하려면: `npx vercel --prod` (Vercel 로그인 필요)

---

## 6. 폴더 구조

```
geto-management/
├─ public/images/
│  ├─ menus/{상품번호}.jpg      # 활성 메뉴 썸네일 155장
│  ├─ steps/                    # 커스텀 단계 사진
│  ├─ notion/                   # 노션 사진 12장 (cup-guide.jpg = 기준선 1·2·3)
│  └─ archive/                  # 숨김 아카이브 썸네일
├─ scripts/
│  ├─ build_seed.py             # 매장 원본 자료 → seed.json + 이미지 재생성
│  └─ seed-supabase.mjs         # seed.json → Supabase 업로드
├─ src/
│  ├─ app/
│  │  ├─ page.tsx               # 홈
│  │  ├─ menu/page.tsx          # 레시피 목록/검색/아카이브
│  │  ├─ recipe/[id]/page.tsx   # 레시피 상세 (+단계별 모드/편집)
│  │  ├─ guide/page.tsx         # 가이드라인 (+추가/수정/순서/삭제)
│  │  ├─ contributors/page.tsx  # 🏆 기여자 명예의 전당
│  │  ├─ history/page.tsx       # 🕘 편집 역사/되돌리기
│  │  └─ api/                   # verify-pin, session, logout, wiki, upload
│  ├─ components/               # AppShell, WikiProvider, RecipeEditor, FocusMode 등
│  ├─ lib/                      # types, auth, supabase, serverData, contributors, image
│  └─ data/seed.json            # 생성된 시드 (156 + 아카이브 17 + 가이드 8)
├─ supabase/schema.sql          # 테이블·RLS·RPC·Storage·뷰
├─ vercel.json                  # regions: ["icn1"]
└─ .env.example
```

## 7. 시드 재생성 (원본 자료가 바뀐 경우)

```bash
python3 scripts/build_seed.py     # 매장 원본 자료(상품목록 DB, img_custom, img_default, notion) 사용
```

- 필요: Python 3 + `xlrd`, `Pillow`
- 원본 자료 경로는 `scripts/build_seed.py` 상단의 `SRC`에서 지정합니다.
- `scripts/build_seed.py`의 `RECIPES` / `ARCHIVE_RECIPES` / `GUIDELINES`에 레시피·가이드라인 원문이 정리되어 있습니다.

## 8. 참고 / 한계

- 로컬 폴백 모드의 편집 내용과 사진은 해당 브라우저에만 저장됩니다 (여러 기기 동기화는 Supabase 연결 후)
- 로컬 폴백에서 사진을 아주 많이 추가하면 브라우저 저장 용량(약 5MB)을 넘을 수 있습니다 → Supabase Storage 사용 권장
- `needs` 59개 메뉴는 노션·vFlat에 레시피가 없거나 제목만 있는 항목입니다. 일부는 통삼겹 조리 등 참고 자료로 초안을 넣어 두었으니 매장에서 확인 후 위키에서 확정해 주세요.
- Supabase Realtime은 기본 비활성 (선택 쿼리는 `schema.sql` 하단 주석 참고)
