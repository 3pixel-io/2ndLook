// 가격 계산 도구 — 등급 배수, 추천가, 최대 매입가, 도착가, 신뢰도 (PRD 7.2, 7.3)
import {
  BUY_GAUGE_DISCOUNT, CATEGORY_MARGIN, CONFIDENCE, CUSTOMS, DEFAULT_MARGIN, GRADE_MULTIPLIER, SHIPPING_COST, priceGroupOf,
} from "../config";
import type { Confidence, ConfidenceScore, Grade } from "../types";

const round1000 = (x: number) => Math.round(x / 1000) * 1000;
const floor1000 = (x: number) => Math.floor(x / 1000) * 1000;
const won = (x: number) => `${Math.round(x).toLocaleString("ko-KR")}원`;

export interface PriceInput {
  median: number | null;        // 기준 시세 (실거래 중앙값 우선, 없으면 웹 호가)
  baseSource: "real" | "ask";   // 기준 시세가 실거래인지 호가인지
  realCount: number;            // 실거래 표본 수
  gradeRange: Grade[];          // gradeRule().range
  category: string | null;
  webMedian?: number | null;    // 웹 시세 (실거래와 비교용)
  lotMissed?: boolean;          // 같은 LOT 거래 없이 기본 모델로 계산했는지
  level?: "lot" | "line" | "brand" | "none"; // 실거래를 어느 수준에서 찾았는지 (brand면 같은 모델이 아님)
  unverified?: string[];        // 미확인 부위 (게이지 안내 문구용)
}

export interface PriceOutput {
  sell: { value: number; low: number; high: number; formula: string } | null;
  buy: { max: number; formula: string; base: "web"; conservative: number } | null; // 살 때 매입가: 웹 시세 기준만 (없으면 null)
  confidence: Confidence;       // 게이지 점수에서 나온 3단계 (5·4 높음 / 3 보통 / 2·1 낮음)
  score: ConfidenceScore;       // 5칸 게이지
  multiplier: number;
  warnings: string[];
}

/** 5칸 게이지 점수 (12-03 확정) */
export function confidenceScore(p: Pick<PriceInput, "baseSource" | "realCount" | "gradeRange" | "median" | "webMedian" | "level" | "lotMissed" | "unverified">): ConfidenceScore {
  const reasons: string[] = [];
  let hint: string | null = null;
  const real = p.baseSource === "real" && p.median != null && p.realCount > 0;
  const level = p.level ?? (real ? "line" : "none");

  // ① 근거가 얼마나 같은 옷인가: 같은 LOT 2 / 같은 기본 모델 1 / 브랜드 평균·웹만 0
  let match = 0;
  if (real && level === "lot") match = 2;
  else if (real && level === "line") { match = 1; if (p.lotMissed) reasons.push("같은 LOT 거래가 없어 기본 모델로 계산했어요"); }
  else if (real && level === "brand") reasons.push("같은 모델 거래가 없어 브랜드 평균이에요");
  else reasons.push("실제 판매 기록이 없어 호가 기준이에요");

  // ② 실거래가 충분한가 (같은 모델일 때만): 5건+ 1 / 2~4건 0.5 / 0~1건 0
  let count = 0;
  if (match > 0) {
    count = p.realCount >= CONFIDENCE.HIGH_MIN_REAL ? 1 : p.realCount >= 2 ? 0.5 : 0;
    if (count < 1) reasons.push(`실거래 ${p.realCount}건${p.realCount < 2 ? "뿐" : ""}이에요`);
  }

  // ③ 등급이 확정됐나
  const graded = p.gradeRange.length === 1 ? 1 : 0;
  if (!graded) {
    reasons.push("미확인 부위가 있어 등급이 범위예요");
    if (p.unverified?.length) hint = `${p.unverified.slice(0, 2).join(", ")} 부위를 사진이나 체크리스트로 확인하면 한 칸 올라가요`;
  }

  // ④ 웹 시세와 맞나: 차이 30% 미만 또는 웹 없음 1 / 30% 이상 0
  let webAgree = 1;
  if (real && p.webMedian && Math.abs(p.webMedian - p.median!) / p.median! >= CONFIDENCE.WEB_DIFF_LOW) {
    webAgree = 0; reasons.push("웹 호가와 30% 넘게 차이 나요");
  }

  const total = match + count + graded + webAgree;
  const score = Math.max(1, Math.min(5, Math.floor(total))) as ConfidenceScore["score"]; // 0.5는 내림
  return { score, parts: { match, count, graded, webAgree }, reasons, hint };
}

/** (구) 3단계 표기: 게이지 5·4 높음 / 3 보통 / 2·1 낮음 */
export function confidenceOf(p: Parameters<typeof confidenceScore>[0]): Confidence {
  const s = confidenceScore(p).score;
  return s >= 4 ? "high" : s === 3 ? "medium" : "low";
}

export function priceCalc(p: PriceInput): PriceOutput {
  const warnings: string[] = [];
  const score = confidenceScore(p);
  const confidence: Confidence = score.score >= 4 ? "high" : score.score === 3 ? "medium" : "low";
  if (p.median == null) {
    return { sell: null, buy: null, confidence: "low", score: { ...score, score: 1 }, multiplier: 1, warnings: ["시세 근거가 없어 적정가를 내지 않아요"] };
  }

  const group = priceGroupOf(p.category);
  const mults = p.gradeRange.map((g) => GRADE_MULTIPLIER[group][g]);
  const multiplier = mults[0];
  const value = round1000(p.median * multiplier);

  // 범위: 등급 범위 + 신뢰도 폭 중 넓은 쪽
  const spread = CONFIDENCE.SCORE_SPREAD[score.score];
  const low = round1000(Math.min(...mults.map((m) => p.median! * m), value * (1 - spread)));
  const high = round1000(Math.max(...mults.map((m) => p.median! * m), value * (1 + spread)));

  // 살 때 (12-03): 내 장부가 아니라 웹 시세 중앙값만 기준으로 한다. 웹 시세가 없으면(아직 안 왔거나 0건) 매입가를 내지 않는다
  // 보수적 판매가 = 웹 시세 × 낮은 쪽 등급 배수와 신뢰도 범위 하단 중 작은 값 × (1 − 게이지 보정)
  const market = p.baseSource === "ask" ? p.median : p.webMedian ?? null;
  const buyBase = market ?? 0;
  const buyLow = Math.min(...mults.map((m) => buyBase * m), buyBase * multiplier * (1 - spread));
  const gaugeCut = BUY_GAUGE_DISCOUNT[score.score] ?? 0;
  const conservative = buyLow * (1 - gaugeCut);
  const margin = (p.category ? CATEGORY_MARGIN[p.category] : undefined) ?? DEFAULT_MARGIN;
  const buyMax = Math.max(0, floor1000(conservative * (1 - margin) - SHIPPING_COST));

  const srcLabel = p.baseSource === "real" ? `실거래 ${p.realCount}건 중앙값` : "판매 중 가격(호가) 중앙값";
  if (p.baseSource === "ask") warnings.push("실제 판매 기록이 없어 판매 중인 가격으로 범위를 보여드려요");
  if (score.parts.webAgree === 0) warnings.push("실거래와 웹 시세 차이가 30% 이상이에요. 범위를 넓게 보세요");

  return {
    sell: {
      value, low, high,
      formula: `${srcLabel} ${won(p.median)} × ${p.gradeRange[0]} ${multiplier}`,
    },
    buy: market == null ? null : {
      max: buyMax,
      formula: `웹 시세 중앙값 ${won(buyBase)} → 보수적 판매가 ${won(round1000(conservative))}${gaugeCut ? ` (게이지 ${score.score}칸 −${Math.round(gaugeCut * 100)}%)` : ""} × (1 − 마진 ${Math.round(margin * 100)}%) − 배송 ${won(SHIPPING_COST)}`,
      base: "web",
      conservative: round1000(conservative),
    },
    confidence, score, multiplier, warnings,
  };
}

/** 해외 직구 도착가 (원). 간이 계산: 과세가격 = 물품가 + 국제배송비 */
export function arrivalPrice(a: {
  priceForeign: number; shippingForeign: number; fx: number;
  itemType: keyof typeof CUSTOMS.DUTY; personalUse: boolean; fromUS: boolean; usdPerForeign?: number;
}): { total: number; duty: number; vat: number; exempt: boolean } {
  const goodsKrw = (a.priceForeign + a.shippingForeign) * a.fx;
  const usd = a.priceForeign * (a.usdPerForeign ?? 1);
  const limit = a.fromUS ? CUSTOMS.EXEMPT_USD_US : CUSTOMS.EXEMPT_USD;
  const exempt = a.personalUse && usd <= limit;
  const duty = exempt ? 0 : goodsKrw * CUSTOMS.DUTY[a.itemType];
  const vat = exempt ? 0 : (goodsKrw + duty) * CUSTOMS.VAT;
  return { total: Math.round(goodsKrw + duty + vat), duty: Math.round(duty), vat: Math.round(vat), exempt };
}
