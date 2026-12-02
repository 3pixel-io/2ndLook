# 2ndLook (세컨룩) Tech Stack PRD

> 모델은 사진을 보는 눈, 계산은 코드. 12-04까지 한 사람이 만들고 Cloud Run에 올릴 수 있는 구조

| 항목 | 내용 |
|---|---|
| 문서 버전 | v1.1 (12-02: Stitch, 참고 사례 검색(선택), 모델 대체·재시도 반영) |
| 작성일 | 2026-11-30 |
| 작성자 | 노은철 |
| 저장소 | https://github.com/3pixel-io/2ndLook |
| 관련 문서 | `2ndLook_PRD.md`, `2ndLook_Design_System_PRD.md` |
| 상태 | 초안. 모델 이름·SDK 버전은 12-01 개발 시작 때 최신 안정 버전으로 고정 |

---

## 1. 기술 원칙

| 원칙 | 뜻 |
|---|---|
| 1. 모델은 보기만, 계산은 코드 | Gemini는 식별과 하자 찾기(JSON)만 한다. 등급·시세·가격은 TypeScript 함수가 계산해 같은 입력이면 항상 같은 결과가 나온다 |
| 2. 서비스는 하나 | Next.js 앱 하나가 화면과 API를 모두 맡는다. 별도 백엔드·DB를 두지 않는다 |
| 3. 키는 서버에만 | 모델 호출은 서버(API Route)에서만 한다. 브라우저에는 키도, 모델 응답 원문도 보내지 않는다 |
| 4. 저장하지 않는다 | 사용자 사진과 검색 결과는 요청 처리 중 메모리에서만 쓰고 버린다 |
| 5. 가장 가벼운 것부터 | 637건은 CSV로 충분하다. 필요해질 때만 DB·ADK로 옮긴다 |

---

## 2. 아키텍처

```
 [휴대폰/PC 브라우저]
   │  ① 사진 1~10장 (브라우저에서 긴 쪽 1600px로 줄여 JPEG)
   ▼
 ┌──────────────────────── Cloud Run (asia-northeast3, 서울) ────────────────────────┐
 │  Next.js 앱                                                                       │
 │  ├─ 화면: /  (업로드)   /report  (리포트)                                           │
 │  └─ POST /api/inspect                                                             │
 │       │                                                                           │
 │       ├─ ② inspectPhotos()  ── Gemini (멀티모달, 구조화 출력 JSON) ── 식별 + 하자 목록 │
 │       ├─ ③ gradeRule()      ── 코드 ── S/A/B/C, 범위                                │
 │       ├─ ④ priceLookup()    ── 코드: trades.csv 중앙값                              │
 │       │                     └─ Gemini + Google 검색 그라운딩 ── 웹 시세(실거래/호가)   │
 │       ├─ ⑤ priceCalc()      ── 코드 ── 추천가·최대 매입가·도착가·신뢰도              │
 │       ├─ ⑥ review()         ── 코드 규칙 점검 + Gemini(문구 생성: 하자 고지·협상 포인트) │
 │       └─ (선택) findSimilarCases() ── 임베딩 메모리 검색 ── 참고한 내 거래 3건          │
 │                                                                                   │
 │  Secret Manager ── GEMINI_API_KEY (환경 변수로 주입)                                │
 │  Cloud Storage  ── gs://2ndlook-data/trades.csv (컨테이너 시작 시 1회 읽어 메모리 보관) │
 └───────────────────────────────────────────────────────────────────────────────────┘
   │  ⑦ 리포트 JSON
   ▼
 [리포트 화면: 등급 → 가격 → 하자 → 고지 문구 → 차트]
```

### 2.1 Gemini 호출을 나눈 이유
| 호출 | 기능 | 나눈 이유 |
|---|---|---|
| A. 검수 | 사진 → 식별 + 하자 JSON (구조화 출력) | 출력 형식을 스키마로 고정해야 코드가 받을 수 있다 |
| B. 웹 시세 | 식별 결과 → Google 검색 그라운딩 → 시세 목록 | 모델에 따라 구조화 출력과 검색 도구를 한 호출에 함께 쓰지 못할 수 있어 분리한다 |
| C. 문구 | 하자 목록 → 하자 고지 문구·협상 포인트 | 계산이 끝난 값만 넣어 문구를 만들게 해, 문구에 없는 하자가 생기지 않게 한다 |

---

## 3. 기술 스택

| 영역 | 선택 | 대안 / 비고 |
|---|---|---|
| 언어 | TypeScript | 화면·API·도구를 한 언어로 |
| 프레임워크 | Next.js (App Router, Route Handlers) | Day2 과제와 같은 구조 |
| 스타일 | Tailwind CSS + CSS 변수 토큰 | Design System PRD 10장 |
| 서체 | Pretendard (self-host) | – |
| 아이콘 | lucide-react | – |
| 차트 | Recharts (가로 막대 1종) | 직접 SVG로 대체 가능 |
| 모델 SDK | `@google/genai` (Google Gen AI SDK) | – |
| 모델 | 검수: Gemini Flash 계열 (기본 `gemini-3.8-flash`, 붐비면 3.7 → 3.6으로 자동 전환) / 문구: Flash-Lite 계열 | 503·429는 2초·5초 재시도 후 다음 모델 |
| 임베딩 (선택) | Gemini 임베딩 모델 | 참고 사례 검색(F-04-1)용. 판매글 임베딩은 미리 계산해 JSON 저장 |
| 검증 | zod (모델 JSON 검증) | 스키마 위반 시 1회 재시도 |
| CSV | papaparse | – |
| 이미지 축소 | 브라우저 Canvas (`createImageBitmap` → `toBlob`) | 서버 이미지 라이브러리 불필요 |
| 테스트 | Vitest (도구 함수 단위 테스트) | – |
| 런타임 | Node.js LTS | – |
| 배포 | Cloud Run (소스 배포 또는 Dockerfile) | Plan B: ADK + Agent Runtime |
| 비밀 | Secret Manager | 로컬은 `.env.local` |
| 데이터 | Cloud Storage (CSV 1개 + 선택: 임베딩 JSON 1개) | BigQuery·외부 벡터 DB 미사용 |
| 로그 | Cloud Logging (구조화 JSON 로그) | 사진·개인정보는 로그에 남기지 않음 |
| 비용 | Cloud Billing 예산 알림 1만 원 | 50% / 90% / 100% |
| 화면 디자인 | **Stitch** | Design System PRD의 토큰·컴포넌트·화면 구성을 프롬프트로 넣어 생성 → `design/` → 구현 |
| 개발 도구 | Antigravity / VS Code | 큰 작업은 Planning 모드(상위 모델)로 계획 → Flash로 실행 |
| 프로토타입 | Gemini Enterprise Agent Designer | 12-01 지시문 시험용 (건너뜀) |

### 3.1 쓰지 않는 것과 이유
| 기술 | 이유 | 다시 볼 시점 |
|---|---|---|
| RAG로 **가격 계산** | 637건은 코드로 걸러 중앙값을 내는 게 정확하고 일관적이다. RAG는 참고 사례 카드·문구 말투에만 쓴다(F-04-1) | – |
| Pinecone (외부 벡터 DB) | 사례 수백 건은 메모리 검색이 더 빠르고(1ms 미만) 시연 중 외부 의존이 없다 | 사용자 검수 기록이 실시간으로 쌓일 때, 또는 수천 건 이상 |
| LangChain.js | 호출 3개짜리 구조는 `@google/genai` 직접 호출이 더 단순하다 | 체인·도구가 크게 늘 때 |
| Supabase | 사진·검수 기록을 저장하지 않는다 | 피드백 루프(등급 맞음/틀림) 도입 때. pgvector로 사례 검색 저장소도 겸함 |
| MCP | 웹 검색은 그라운딩, 실거래는 코드 도구로 충분 | 플랫폼 공식 API 연동 때 |
| A2A | 외부 에이전트와 협력할 일이 없다 | – |
| ADK | MVP는 API Route에서 도구를 직접 부르는 쪽이 빠르다 | 도구가 늘거나 흐름 제어가 복잡해질 때 |
| DB (Firestore 등) | 사용자 데이터를 저장하지 않는다 | 사용자 수정 기록으로 기준을 보정할 때 |

---

## 4. API 명세

### 4.1 `POST /api/inspect`
- 요청: `multipart/form-data`

| 필드 | 형식 | 필수 | 설명 |
|---|---|---|---|
| `photos` | image/jpeg 1~10개 | ✓ | 브라우저에서 긴 쪽 1600px, 품질 0.85로 줄인 파일. 전체 8MB 이하 |
| `slots` | string[] | – | 각 사진의 촬영 칸 (front, back, neck_tag, cuff, hem, defect) |
| `perspective` | `"sell"` \| `"buy"` | – | 기본 `sell` |
| `askingPrice` | number | – | 판매자가 부른 가격 (구매 관점) |

- 응답 `200`:

```json
{
  "requestId": "insp_01J...",
  "item": { "type": "bottom", "brand": "Levi's", "line": "501", "era": "1990s", "madeIn": "USA", "confidence": 0.8 },
  "grade": { "value": "B", "range": ["B"], "reason": "Moderate 하자 2개" },
  "defects": [
    { "photo": 4, "area": "소매 끝", "kind": "해짐", "severity": "Moderate", "note": "오른쪽 소매 끝 약 1cm 올 풀림" },
    { "photo": 6, "area": "밑단", "kind": "얼룩", "severity": "Moderate", "note": "밑단 앞쪽 작은 얼룩" }
  ],
  "unverified": ["겨드랑이"],
  "photoSuggestions": ["겨드랑이 안쪽 클로즈업"],
  "price": {
    "sell": { "value": 98000, "range": null, "formula": "실거래 12건 중앙값 115,000원 × B 0.85" },
    "buy":  { "max": 49000, "formula": "98,000원 × (1 − 0.46) − 3,800원" },
    "confidence": "medium",
    "sources": [
      { "type": "real", "name": "3pixel", "count": 12 },
      { "type": "ask",  "name": "번개장터", "count": 3, "url": "https://..." }
    ]
  },
  "chart": { "S": 132000, "A": 115000, "B": 98000, "C": 75000 },
  "texts": {
    "disclosure": "오른쪽 소매 끝에 약 1cm 올 풀림, 밑단 앞쪽에 작은 얼룩이 있습니다. 착용에는 문제없습니다.",
    "negotiation": ["소매 끝 해짐", "밑단 얼룩"]
  },
  "timingsMs": { "inspect": 9000, "search": 6000, "texts": 2500, "total": 18500 }
}
```

- 오류:

| 코드 | 상황 | 화면 처리 |
|---|---|---|
| 400 | 사진 없음, 11장 이상, 8MB 초과, 이미지 아님 | 업로드 화면 오류 문구 |
| 422 | 옷·신발·가방이 아님 | "옷·신발·가방의 상태 검수만 도와드려요" |
| 429 | 모델 할당량 초과 | "잠시 후 다시 시도해 주세요" + 재시도 버튼 |
| 502 | 모델 응답이 스키마에 맞지 않음 (재시도 후에도) | 전체 실패 배너 |
| 200 (부분 실패) | 웹 시세 실패 | 200으로 응답하되 `sources`에 웹 없음, 신뢰도 낮춤, `warnings`에 사유 |

- 살 때 / 팔 때 전환은 **클라이언트에서** 응답의 `price.sell` / `price.buy`를 바꿔 보여준다. 다시 호출하지 않는다.

---

## 5. 모듈 설계

```
2ndLook/
├─ app/
│  ├─ page.tsx                  # 업로드
│  ├─ report/page.tsx           # 리포트 (상태는 sessionStorage가 아닌 메모리/URL 상태로)
│  └─ api/inspect/route.ts      # 오케스트레이션 (메인 에이전트 역할)
├─ lib/
│  ├─ gemini/
│  │  ├─ client.ts              # @google/genai 클라이언트 (서버 전용)
│  │  ├─ inspect.ts             # 호출 A: 식별 + 하자 (구조화 출력)
│  │  ├─ webPrice.ts            # 호출 B: 검색 그라운딩 시세
│  │  └─ texts.ts               # 호출 C: 고지 문구·협상 포인트
│  ├─ tools/
│  │  ├─ gradeRule.ts           # 등급 규칙
│  │  ├─ priceLookup.ts         # 실거래 중앙값
│  │  └─ priceCalc.ts           # 배수·도착가·최대 매입가·신뢰도
│  ├─ data/loadTrades.ts        # GCS에서 CSV 1회 로드 + 메모리 캐시
│  ├─ schema.ts                 # zod 스키마 (Defect, InspectResult, Report)
│  └─ config.ts                 # 등급 배수, 카테고리 마진, 관세율 (숫자는 여기 한 곳에)
├─ components/                  # Design System PRD 4장
├─ eval/
│  ├─ answer_key.csv            # 정답 30~50건 (사진 경로, 정답 등급, 정답 하자)
│  └─ run.ts                    # 일치율·놓친/없는 하자·일관성 측정
├─ tests/                       # Vitest: gradeRule, priceCalc, priceLookup
├─ Dockerfile
├─ .env.local                   # 커밋 금지
└─ .gitignore
```

### 5.1 호출 A: 검수 (구조화 출력)

```ts
// lib/gemini/inspect.ts (요지)
import { GoogleGenAI, Type } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const schema = {
  type: Type.OBJECT,
  properties: {
    item: { type: Type.OBJECT, properties: {
      type: { type: Type.STRING, enum: ["top","bottom","outer","shoes","bag","other","not_garment"] },
      brand: { type: Type.STRING }, line: { type: Type.STRING },
      era: { type: Type.STRING }, madeIn: { type: Type.STRING },
      confidence: { type: Type.NUMBER } } },
    defects: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: {
      photo: { type: Type.INTEGER },
      area: { type: Type.STRING, enum: ["목·카라","소매 끝","밑단","겨드랑이","지퍼·단추","원단 전체"] },
      kind: { type: Type.STRING, enum: ["얼룩","구멍","핀홀·담배빵","찢어짐","해짐","늘어짐","보풀","색 바램","기타"] },
      severity: { type: Type.STRING, enum: ["Gentle","Moderate","Fair"] },
      note: { type: Type.STRING } },
      required: ["photo","area","kind","severity"] } },
    unverified: { type: Type.ARRAY, items: { type: Type.STRING } },
    fadeTag: { type: Type.STRING, enum: ["none","Light Faded","Faded","Hard Faded"] },
    notes: { type: Type.ARRAY, items: { type: Type.STRING } },   // 하자 아닌 정보: 택 없음 등
    photoSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["item","defects","unverified"],
};

export async function inspectPhotos(images: { data: string; mime: string }[]) {
  const res = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL_INSPECT!,          // 예: Flash 계열, 12-01 고정
    contents: [{ role: "user", parts: [
      { text: INSPECT_PROMPT },                         // PRD 6.4 지시문 + 기준표
      ...images.map((im, i) => [{ text: `사진 ${i + 1}` }, { inlineData: { data: im.data, mimeType: im.mime } }]).flat(),
    ]}],
    config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
  });
  return InspectResult.parse(JSON.parse(res.text!)); // zod 검증, 실패 시 1회 재시도
}
```

- `temperature: 0`으로 같은 사진에 같은 결과가 나오도록 한다 (일관성 지표)
- 사진마다 앞에 `사진 n` 텍스트를 붙여 모델이 사진 번호를 정확히 쓰게 한다

### 5.2 호출 B: 웹 시세 (검색 그라운딩)
- `config.tools: [{ googleSearch: {} }]`로 호출하고, 응답 본문과 그라운딩 메타데이터의 출처 URL을 함께 받는다
- 모델에게 "판매완료 / 판매 중을 구분해 가격·플랫폼·날짜만 목록으로" 요청하고, 서버에서 파싱해 `type: real | ask`로 나눈다
- 가격·URL만 쓰고, 다른 판매자의 사진·설명 문장은 응답에 넣지 않는다. 결과는 저장하지 않는다

### 5.3 코드 도구
| 함수 | 핵심 로직 | 테스트 |
|---|---|---|
| `gradeRule(defects, unverified, fadeTag)` | Fair ≥1 또는 Moderate ≥4 → C / Moderate ≥1 또는 Gentle ≥3 → B / Gentle ≥1 → A / 없음 → S. Hard Faded면 최고 B. 미확인 있으면 한 단계 아래까지 범위 | 경계값 + 페이딩 케이스, 정답표 45벌로 회귀 테스트 |
| `priceLookup(item)` | 브랜드·카테고리·품목으로 필터 → 중앙값의 0.5배 미만·2배 초과 제거 → 중앙값, 건수. 없으면 브랜드만으로 넓혀 재시도 | 표본 0/1/5/20건 |
| `priceCalc(median, grade, category, overseas?)` | 추천가 = 중앙값 × 배수 / 최대 매입가 = 추천가 × (1 − 마진) − 3,800 / 도착가 = 물품가 × 환율 + 배송비 + 관부가세 / 신뢰도 규칙 | 등급별·카테고리별·해외 여부 |

| `findSimilarCases(query, k=3)` (선택) | 질의(옷 종류 + 하자 요약)를 임베딩 → 미리 계산한 판매글 임베딩과 코사인 유사도 → 상위 3건. 같은 브랜드를 먼저 거른 뒤 검색 | 유사도 내림차순, 같은 사례 중복 없음 |

- 배수·마진·관세율은 `lib/config.ts` 한 곳에만 둔다
- `findSimilarCases`는 함수 하나로 감싸 둬서, 나중에 Pinecone·pgvector로 바꿀 때 안쪽만 교체한다

### 5.4 오케스트레이션 (메인 에이전트 역할)
```ts
// app/api/inspect/route.ts (요지)
const insp = await inspectPhotos(images);                 // A
if (insp.item.type === "not_garment") return json(422, ...);
const grade = gradeRule(insp.defects, insp.unverified);    // 코드
const [real, web] = await Promise.all([                    // 병렬
  priceLookup(insp.item),
  webPrice(insp.item).catch(() => null),                   // B, 실패해도 계속
]);
const price = priceCalc({ real, web, grade, item: insp.item });
const issues = review({ insp, grade, price });             // 규칙 점검: 하자-등급 일치, 실거래/웹 30% 차이 등
const texts = await makeTexts(insp.defects, price);        // C
return json(200, { ...insp, grade, price, texts, warnings: issues });
```

---

## 6. 데이터

### 6.1 `trades.csv` 스키마 (UTF-8 BOM)
| 컬럼 | 예 | 사용 |
|---|---|---|
| 날짜 | 2026-07-14 | 최근 거래 우선 정렬 |
| 상품명 | 90s Levi's 501 USA | 표시용 아님 (내부 매칭) |
| 브랜드 | Levi's | 필터 |
| 카테고리 | 데님·워크·밀리터리 | 필터, 마진 |
| 연대 | 1990s | 필터 |
| USA생산 | Y | 필터 |
| 사이즈 | W32 | – |
| 매입가 / 판매가 / 배송비 / 수익 / 마진율 | 숫자 | 판매가 = 중앙값 계산 |
| 상태 | 판매완료 / 재고 / 개인소장 | **판매완료만** 시세에 사용 |
| 플랫폼 / 플랫폼그룹 | 후루츠패밀리 / 국내 | 출처 표시 |
| 등급 (추가 예정) | B | 12-01 501 16건부터 기입, 배수 산정 |

### 6.2 보관과 공개 범위
- 사업 매출 정보이므로 **CSV는 GitHub에 올리지 않는다** (`.gitignore`에 `data/*.csv`). 저장소가 공개라면 특히 주의
- Cloud Storage 비공개 버킷에 두고, Cloud Run 서비스 계정에만 읽기 권한(`roles/storage.objectViewer`)
- 컨테이너 시작 시 1회 읽어 메모리에 캐시 (637건, 수백 KB)

### 6.3 평가 데이터 `eval/answer_key.csv`
| 컬럼 | 설명 |
|---|---|
| id, photos | 사진 파일 경로 목록 |
| gold_grade | 본인 등급 |
| gold_defects | `사진번호:부위:종류:강도` 목록 |
- 사진은 저장소에 올리지 않고 로컬·비공개 버킷에 둔다

---

## 7. 환경 변수와 비밀

| 이름 | 로컬 | Cloud Run | 비고 |
|---|---|---|---|
| `GEMINI_API_KEY` | `.env.local` | Secret Manager → 환경 변수 | **절대 커밋·채팅·메일에 쓰지 않음** |
| `GEMINI_MODEL_INSPECT` | `.env.local` | 환경 변수 | 12-01 고정 |
| `GEMINI_MODEL_FALLBACKS` | `.env.local` | 환경 변수 | 검수 대체 모델 목록 (예: `gemini-3.7-flash,gemini-3.6-flash`) |
| `GEMINI_MODEL_TEXT` | `.env.local` | 환경 변수 | 검색·문구용 (Flash-Lite 계열) |
| `TRADES_CSV_URI` | 로컬 경로 | `gs://2ndlook-data/trades.csv` | – |
| `FX_USD_KRW` 등 | `.env.local` | 환경 변수 | 환율 기준값, 리포트에 기준일 표시 |

`.gitignore` 필수 항목:
```
.env*
!.env.example
data/*.csv
eval/photos/
node_modules/
.next/
```

> 대안: Cloud Run에서 Vertex AI로 Gemini를 호출하면 서비스 계정 권한으로 동작해 API 키 자체가 필요 없다. MVP는 Day2와 같은 API 키 방식으로 시작하고, 시간이 남으면 전환한다.

---

## 8. 배포

### 8.1 Cloud Run 설정
| 항목 | 값 | 이유 |
|---|---|---|
| 리전 | `asia-northeast3` (서울) | 사용자와 가까움 |
| 최소 / 최대 인스턴스 | 0 / 2 | 요청 없을 때 비용 0에 가깝게, 시연 동시 접속 대비 |
| CPU / 메모리 | 1 vCPU / 1GiB | 이미지 base64 처리 여유 |
| 요청 제한 시간 | 120초 | 모델 3회 호출 + 재시도 여유 |
| 동시 요청 | 10 | – |
| 인증 | 공개 (allUsers 호출 허용) | 심사위원이 URL로 바로 사용 |
| 시연 전 | 최소 인스턴스를 12-05·12-07 시연 시간에만 1로 | 첫 요청 지연(콜드 스타트) 방지, 끝나면 0으로 |

### 8.2 배포 명령 (예시)
```bash
# 1회: 비밀 등록 (키 값은 터미널에서 직접 입력, 어디에도 붙여넣지 않기)
gcloud secrets create gemini-api-key --replication-policy=automatic
printf "%s" "$GEMINI_API_KEY" | gcloud secrets versions add gemini-api-key --data-file=-

# 배포 (소스에서 바로 빌드)
gcloud run deploy secondlook \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --min-instances 0 --max-instances 2 \
  --memory 1Gi --timeout 120 \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest \
  --set-env-vars GEMINI_MODEL_INSPECT=<모델명>,TRADES_CSV_URI=gs://2ndlook-data/trades.csv
```

### 8.3 Plan B
| 상황 | 대안 |
|---|---|
| Cloud Run 빌드·배포 실패 | Dockerfile로 직접 빌드 후 재배포. 그래도 막히면 로컬 실행 화면 + Agent Designer 프로토타입으로 시연 |
| "에이전트 배포" 요건을 따로 요구받음 | 같은 도구 함수를 ADK 도구로 감싸 Agent Runtime에 배포, 웹앱은 그 엔드포인트를 호출 |

---

## 9. 성능·비용 예산

| 항목 | 목표 | 방법 |
|---|---|---|
| 전체 응답 | 사진 6장 기준 30초 이내 | 이미지 축소, 호출 B를 실거래 조회와 병렬, 문구 호출은 짧게 |
| 업로드 크기 | 요청당 8MB 이하 | 1600px·품질 0.85 → 장당 약 300~600KB |
| 모델 호출 | 검수 1회당 3회 (A·B·C) | 살 때/팔 때 전환은 재호출 없음 |
| 검수 1회 비용 | 12-01 측정 후 기록 | 응답의 토큰 사용량을 로그로 남겨 합산 |
| 월 비용 상한 | 1만 원 알림 | Cloud Billing 예산 알림, 데모 후 서비스·버킷 정리 |

---

## 10. 로그와 관찰

- 구조화 로그: `requestId`, 단계별 소요 시간, 모델 이름, 토큰 수, 등급, 신뢰도, 오류 코드
- **남기지 않는 것**: 사진 데이터, 모델 원문 응답 전체, 사용자 입력 가격 외 개인 정보
- Cloud Logging에서 `requestId`로 한 요청의 흐름을 추적

---

## 11. 테스트와 평가

| 종류 | 대상 | 기준 |
|---|---|---|
| 단위 테스트 (Vitest) | `gradeRule`, `priceCalc`, `priceLookup` | 모든 경계값 통과. 커밋 전 실행 |
| 스키마 테스트 | 모델 응답 zod 검증 | 위반 시 1회 재시도, 그래도 실패면 502 |
| 평가 스크립트 `eval/run.ts` | 정답 30~50건 + 데모 6벌 | 일치율 80% 이상(1등급 이내), 정확 일치율 기록, 없는 하자 한 벌당 0.5개 이하 |
| 일관성 | 같은 세트 3회 | 같은 등급 |
| 시연 리허설 | 12-04 배포 URL | 4개 시연 장면이 끊김 없이 동작 |

---

## 12. 보안 체크리스트
- [ ] API 키는 `.env.local`과 Secret Manager에만. GitHub·메일·카톡·AI 채팅창에 절대 입력하지 않는다
- [ ] 모델 호출은 서버(API Route)에서만. 클라이언트 번들에 `GEMINI_` 변수가 없는지 빌드 결과 확인
- [ ] `trades.csv`, 평가 사진은 저장소에 없음
- [ ] 업로드 파일 형식·크기 서버에서 다시 검사
- [ ] 사진은 처리 후 메모리에서 버리고 디스크·로그에 남기지 않음
- [ ] 외부 링크는 `rel="noopener noreferrer"`로 새 창

---

## 13. 일정별 기술 작업

| 날짜 | 작업 | 완료 확인 |
|---|---|---|
| 12-01 (화) | 저장소 정리(`.gitignore`, README), Next.js 생성, `config.ts`·`gradeRule`·`priceLookup` + 단위 테스트, 501 16건으로 배수 확정, Agent Designer로 지시문 시험, 모델 이름 고정 | 테스트 통과 |
| 12-02 (수) | 호출 A·B·C 구현, `/api/inspect` 연결, 업로드·리포트 화면 1차 | 로컬에서 사진 → 리포트 |
| 12-03 (목) | **Stitch로 화면 생성 → `design/` → 구현**, GCS·Secret Manager 설정, **Cloud Run 배포**, 차트 | 배포 URL 동작 |
| 12-04 (금) | `eval/run.ts`로 45벌 지표 측정, 지시문 보정, 응답 시간 측정, 백업 영상. 시간 되면 `findSimilarCases` + 임베딩 JSON | 지표 표 완성, MVP 완료 |
| 12-05 (토) | 시연 시간에 최소 인스턴스 1, 끝나면 0 | 시연 성공 |

---

## 14. 기술 결정 기록 (ADR 요약)

| # | 결정 | 이유 | 버린 대안 |
|---|---|---|---|
| 1 | Next.js 단일 앱 + Cloud Run | 한 사람·5일 일정, Day2 경험 재사용 | 별도 백엔드 + 프론트 |
| 2 | 등급·가격은 코드 도구 | 일관성, "LLM 대답에 그친다" 반박 | 모델이 등급·가격까지 판단 |
| 3 | 실거래는 CSV 코드 조회 | 중앙값·이상치 처리가 정확 | RAG(데이터 스토어) |
| 4 | Gemini 호출 3회 분리 | 구조화 출력·검색 도구 조합 제약, 문구 환각 방지 | 한 번에 다 처리 |
| 5 | 사진·검색 결과 비저장 | 저작권·개인정보 위험 최소화 | 이력 저장 |
| 6 | Agent Designer는 프로토타입만 | 라이선스 계정만 접속 가능 | Agent Designer 앱을 최종 화면으로 |
| 7 | 화면은 Stitch로 생성 후 구현 | 디자인 시간 단축, 수업 도구 활용 | 처음부터 직접 코딩 |
| 8 | 참고 사례 검색은 메모리 벡터 검색 (선택 기능) | 사례 수백 건, 시연 안정성 | Pinecone·LangChain 즉시 도입 |
| 9 | 검수 모델 자동 전환 + 재시도 | 12-02 첫 시험에서 503(붐빔) 발생 | 단일 모델 고정 |
