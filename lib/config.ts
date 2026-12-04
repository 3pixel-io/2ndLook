// 숫자는 여기 한 곳에만 둔다. 12-01 확정·잠정값 (docs/2ndLook_PRD.md 7장)
import type { Grade } from "./types";

export type PriceGroup = "denim_work" | "other";

/** 카테고리 → 가격 그룹 */
export const CATEGORY_GROUP: Record<string, PriceGroup> = {
  "데님·워크·밀리터리": "denim_work",
};
export const priceGroupOf = (category: string | null | undefined): PriceGroup =>
  (category && CATEGORY_GROUP[category]) || "other";

/** 등급 배수 (12-01 잠정: 501·B11·러셀 47건 기준) */
export const GRADE_MULTIPLIER: Record<PriceGroup, Record<Grade, number>> = {
  denim_work: { S: 1.1, A: 1.0, B: 0.9, C: 0.9 },   // 데님·워크는 상태보다 개체 특성 영향이 큼
  other:      { S: 1.15, A: 1.0, B: 0.85, C: 0.55 }, // 러셀 후드집업 C/B 0.62
};

/** 카테고리별 목표 마진 (최대 매입가 계산용) */
export const CATEGORY_MARGIN: Record<string, number> = {
  "아카이브·디자이너": 0.32,
  "스트리트·스포츠": 0.44,
  "데님·워크·밀리터리": 0.46,
  "잡화·기타": 0.51,
  "빈티지 그래픽": 0.55,
  "밴드·아티스트": 0.55,
};
export const DEFAULT_MARGIN = 0.45;

/** 팔 때 = 웹 시세 기준 (12-03): 판매완료가 이만큼 있으면 판매완료 중앙값, 아니면 판매 중 가격 × 호가 보정 */
export const WEB_SELL = {
  MIN_SOLD: 3,          // 판매완료 3건 이상이면 판매완료 중앙값을 쓴다
  ASK_DISCOUNT: 0.9,    // 호가 보정 (가정값: 판매 중 가격은 실제 팔리는 가격보다 높게 올라오는 경향). 화면에 그대로 보여준다
  ENOUGH: 5,            // 웹 가격 5건 이상이면 '건수 충분' (미만이면 적정가를 범위로만 표시)
  TRIM_FROM: 5,         // 5건 이상이면 양 끝 1건씩 빼고 중앙값 (12-04)
  DOMESTIC_MIN: 3,      // 국내 판매글이 3건 이상이면 국내만으로 계산 (12-04)
  WIDE_RATIO: 1.8,      // 상위 25% ÷ 하위 25%가 이 이상이면 게이지 한 칸 감점 (12-04)
  FOREIGN_DISCOUNT: 1.0, // 국내 판매글이 하나도 없을 때 해외 가격 배율. 12-04 판매자 결정: 기준이 없으니 그대로(1.0) 쓰고 게이지·안내로 알림 (이전 0.8 가정값, 12-04: 같은 바지 일본 28만~31만 vs 국내 22만~24만 → 약 0.8). 화면에 그대로 보여준다
  FOREIGN_MIN: 0.7,     // 국내 기준으로 맞출 때 해외 배율의 하한·상한 (12-04: 0.6~1.3 → 0.7~1.2)
  FOREIGN_MAX: 1.2,
  CALIBRATE_MIN: 2,     // 국내 판매글이 이만큼 있어야 해외 배율을 국내에 맞춘다 (12-04)
  FEW_DISCOUNT: 0.9,    // 판매글이 3건 미만일 때 국내 판매글로 내는 참고가 배율 (12-04)
  MIN_ITEMS: 3,         // 웹 판매글이 3건 미만이면 적정가를 내지 않음 (12-04)
  LEDGER_MIN: 3,        // 같은 모델 내 실거래가 3건 이상이면 웹 시세와 반반 (12-04 D안)
};

/** 살 때 신뢰도 게이지 보정 (12-03): 게이지가 낮을수록 보수적 판매가를 더 낮춰 덜 주고 산다 */
export const BUY_GAUGE_DISCOUNT: Record<number, number> = { 5: 0, 4: 0, 3: 0.05, 2: 0.1, 1: 0.1 };

/** 배송·포장비 (원) */
export const SHIPPING_COST = 3800;

/** 시세 조회 규칙 */
export const LOOKUP = {
  OUTLIER_LOW: 0.5,       // 중앙값의 0.5배 미만 제거
  OUTLIER_HIGH: 2.0,      // 중앙값의 2배 초과 제거
  MIN_COLOR_MATCH: 3,     // 같은 색상이 3건 이상이면 색상으로 좁힘
  SAMPLE_SIZE: 5,
};

/** 신뢰도 규칙 (PRD 7.3) */
export const CONFIDENCE = {
  HIGH_MIN_REAL: 5,       // 실거래 5건 이상 + 등급 확정 → 높음
  WEB_DIFF_LOW: 0.3,      // 실거래와 웹 시세 차이 30% 이상 → 낮음
  RANGE_SPREAD: { high: 0.1, medium: 0.15, low: 0.2 }, // (구) 3단계 범위 폭
  SCORE_SPREAD: { 5: 0.08, 4: 0.1, 3: 0.15, 2: 0.18, 1: 0.2 } as Record<number, number>, // 게이지 칸별 범위 폭 (±)
};

/** 관부가세 (해외 직구 도착가) */
export const CUSTOMS = {
  DUTY: { clothing: 0.13, shoes: 0.13, bag: 0.08 } as const,
  VAT: 0.1,
  EXEMPT_USD: 150,        // 자가사용 면세 한도
  EXEMPT_USD_US: 200,     // 미국발
};

/** 브랜드 별칭 → 장부 표기 */
export const BRAND_ALIAS: Record<string, string> = {
  "levi's": "levis", "리바이스": "levis", "levi": "levis",
  "russell athletic": "russell", "러셀": "russell", "러셀 애슬레틱": "russell",
  "칼하트": "carhartt", "carhartt wip": "carhartt",
};

/** 색상 키워드 (상품명 매칭용) */
export const COLOR_KEYWORDS: Record<string, string[]> = {
  black: ["블랙", "흑청", "blk", "black"],
  navy: ["네이비", "navy", "mdt"],
  gray: ["그레이", "회색", "gray", "grey"],
  red: ["레드", "red"],
  green: ["그린", "green"],
  moss: ["mos", "모스", "moss"],
  brown: ["브라운", "brn", "brown"],
  tan: ["탄", "tan", "베이지"],
  blue: ["연청", "중청", "blue"],
};

/** 리바이스 5자리 LOT는 보통 LVC 복각. 아래는 LVC가 아닌 일반 빈티지 LOT(예외)만 적는다 */
export const NON_LVC_LOTS = ["20517", "40517"];
