// 가격 계산 도구 — 등급 배수, 추천가, 최대 매입가, 도착가, 신뢰도 (PRD 7.2, 7.3)
import {
  CATEGORY_MARGIN, CONFIDENCE, CUSTOMS, DEFAULT_MARGIN, GRADE_MULTIPLIER, SHIPPING_COST, priceGroupOf,
} from "../config";
import type { Confidence, Grade } from "../types";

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
}

export interface PriceOutput {
  sell: { value: number; low: number; high: number; formula: string } | null;
  buy: { max: number; formula: string } | null;
  confidence: Confidence;
  multiplier: number;
  warnings: string[];
}

export function confidenceOf(p: Pick<PriceInput, "baseSource" | "realCount" | "gradeRange" | "median" | "webMedian" | "level" | "lotMissed">): Confidence {
  if (p.median == null || p.baseSource === "ask" || p.realCount === 0) return "low";
  if (p.level === "brand") return "low"; // 같은 모델이 아닌 브랜드 평균은 참고용
  if (p.webMedian && Math.abs(p.webMedian - p.median) / p.median >= CONFIDENCE.WEB_DIFF_LOW) return "low";
  if (p.realCount >= CONFIDENCE.HIGH_MIN_REAL && p.gradeRange.length === 1 && !p.lotMissed) return "high";
  return "medium";
}

export function priceCalc(p: PriceInput): PriceOutput {
  const warnings: string[] = [];
  const confidence = confidenceOf(p);
  if (p.median == null) {
    return { sell: null, buy: null, confidence: "low", multiplier: 1, warnings: ["시세 근거가 없어 적정가를 내지 않아요"] };
  }

  const group = priceGroupOf(p.category);
  const mults = p.gradeRange.map((g) => GRADE_MULTIPLIER[group][g]);
  const multiplier = mults[0];
  const value = round1000(p.median * multiplier);

  // 범위: 등급 범위 + 신뢰도 폭 중 넓은 쪽
  const spread = CONFIDENCE.RANGE_SPREAD[confidence];
  const low = round1000(Math.min(...mults.map((m) => p.median! * m), value * (1 - spread)));
  const high = round1000(Math.max(...mults.map((m) => p.median! * m), value * (1 + spread)));

  const margin = (p.category ? CATEGORY_MARGIN[p.category] : undefined) ?? DEFAULT_MARGIN;
  const buyMax = Math.max(0, floor1000(value * (1 - margin) - SHIPPING_COST));

  const srcLabel = p.baseSource === "real" ? `실거래 ${p.realCount}건 중앙값` : "판매 중 가격(호가) 중앙값";
  if (p.baseSource === "ask") warnings.push("실제 판매 기록이 없어 판매 중인 가격으로 범위를 보여드려요");
  if (confidence === "low" && p.webMedian && p.baseSource === "real") warnings.push("실거래와 웹 시세 차이가 30% 이상이에요");

  return {
    sell: {
      value, low, high,
      formula: `${srcLabel} ${won(p.median)} × ${p.gradeRange[0]} ${multiplier}`,
    },
    buy: {
      max: buyMax,
      formula: `${won(value)} × (1 − 마진 ${Math.round(margin * 100)}%) − 배송 ${won(SHIPPING_COST)}`,
    },
    confidence, multiplier, warnings,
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
