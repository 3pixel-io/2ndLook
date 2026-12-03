import { describe, it, expect } from "vitest";
import { priceCalc, confidenceOf, confidenceScore, arrivalPrice, webPriceInput } from "../lib/tools/priceCalc";

describe("priceCalc: PRD 8장 리포트 예시", () => {
  // 그 외 카테고리 기준 (배수 B 0.85)
  const out = priceCalc({
    median: 115000, baseSource: "real", realCount: 12, gradeRange: ["B"], category: "스트리트·스포츠",
  });
  it("판매 추천가 = 115,000 × 0.85 = 97,750 → 98,000", () => expect(out.sell?.value).toBe(98000));
  it("살 때는 웹 시세 기준이라, 웹 시세가 없으면 매입가를 내지 않는다", () => expect(out.buy).toBeNull());
  it("실거래 12건 + 등급 확정 → 신뢰도 높음", () => expect(out.confidence).toBe("high"));
  it("계산식이 리포트에 그대로 쓸 수 있는 문장", () => expect(out.sell?.formula).toContain("실거래 12건 중앙값"));
});

describe("priceCalc: 카테고리별 배수", () => {
  it("데님·워크 C → 0.90", () => {
    const r = priceCalc({ median: 100000, baseSource: "real", realCount: 10, gradeRange: ["C"], category: "데님·워크·밀리터리" });
    expect(r.multiplier).toBe(0.9);
    expect(r.sell?.value).toBe(90000);
  });
  it("후드(스트리트·스포츠) C → 0.55", () => {
    const r = priceCalc({ median: 144000, baseSource: "real", realCount: 10, gradeRange: ["C"], category: "스트리트·스포츠" });
    expect(r.multiplier).toBe(0.55);
    expect(r.sell?.value).toBe(79000);
  });
  it("등급 범위 [B, C]면 low/high가 두 등급을 모두 포함", () => {
    const r = priceCalc({ median: 100000, baseSource: "real", realCount: 10, gradeRange: ["B", "C"], category: "스트리트·스포츠" });
    expect(r.sell!.low).toBeLessThanOrEqual(55000);
    expect(r.sell!.high).toBeGreaterThanOrEqual(85000);
    expect(r.confidence).toBe("medium");
  });
});

describe("confidenceOf (PRD 7.3)", () => {
  it("호가만 → 낮음", () => expect(confidenceOf({ median: 1, baseSource: "ask", realCount: 0, gradeRange: ["A"] })).toBe("low"));
  it("실거래 3건 → 보통", () => expect(confidenceOf({ median: 1, baseSource: "real", realCount: 3, gradeRange: ["A"] })).toBe("medium"));
  it("실거래와 웹 30% 이상 차이 → 한 칸 깎여 보통(3칸)", () =>
    expect(confidenceOf({ median: 100000, baseSource: "real", realCount: 10, gradeRange: ["A"], webMedian: 140000 })).toBe("medium"));
});

describe("priceCalc: 시세 없음", () => {
  it("median null → 가격을 내지 않음", () => {
    const r = priceCalc({ median: null, baseSource: "ask", realCount: 0, gradeRange: ["B"], category: null });
    expect(r.sell).toBeNull();
    expect(r.buy).toBeNull();
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe("arrivalPrice (관부가세)", () => {
  it("자가사용 $100 의류 → 면세", () => {
    const r = arrivalPrice({ priceForeign: 100, shippingForeign: 20, fx: 1400, itemType: "clothing", personalUse: true, fromUS: false });
    expect(r.exempt).toBe(true);
    expect(r.total).toBe(168000);
  });
  it("사업 목적 $100 의류 → 관세 13% + 부가세 10%", () => {
    const r = arrivalPrice({ priceForeign: 100, shippingForeign: 20, fx: 1400, itemType: "clothing", personalUse: false, fromUS: false });
    expect(r.duty).toBe(21840);              // 168,000 × 0.13
    expect(r.vat).toBe(18984);               // (168,000 + 21,840) × 0.1
    expect(r.total).toBe(208824);
  });
  it("미국발 $180 자가사용 → 면세 ($200 한도)", () => {
    const r = arrivalPrice({ priceForeign: 180, shippingForeign: 0, fx: 1400, itemType: "clothing", personalUse: true, fromUS: true });
    expect(r.exempt).toBe(true);
  });
});

describe("브랜드 평균 신뢰도", () => {
  it("같은 모델이 없어 브랜드 평균이면 신뢰도 low", () => {
    expect(confidenceOf({ median: 115000, baseSource: "real", realCount: 13, gradeRange: ["B"], level: "brand" })).toBe("low");
  });
  it("같은 LOT 거래 없이 기본 모델로 계산하면 5칸이 되지 않는다", () => {
    expect(confidenceScore({ median: 104000, baseSource: "real", realCount: 5, gradeRange: ["B"], level: "line", lotMissed: true }).score).toBe(4);
  });
});

describe("신뢰도 게이지 5칸 (12-03 확정 표)", () => {
  const base = { median: 150000, baseSource: "real" as const };
  it("같은 LOT 6건 + 등급 확정 → 5칸", () =>
    expect(confidenceScore({ ...base, realCount: 6, gradeRange: ["B"], level: "lot" }).score).toBe(5));
  it("일반 501 실거래 8건 + B 확정 → 4칸", () =>
    expect(confidenceScore({ ...base, realCount: 8, gradeRange: ["B"], level: "line" }).score).toBe(4));
  it("646: 실거래 1건 + B 확정 + 웹과 30% 넘게 차이 → 2칸, 이유 2개", () => {
    const s = confidenceScore({ ...base, realCount: 1, gradeRange: ["B"], level: "line", webMedian: 350000 });
    expect(s.score).toBe(2);
    expect(s.reasons).toEqual(["실거래 1건뿐이에요", "웹 호가와 30% 넘게 차이 나요"]);
  });
  it("646: 가랑이 미확인(B~C) → 1칸, 사진 추가 안내", () => {
    const s = confidenceScore({ ...base, realCount: 1, gradeRange: ["B", "C"], level: "line", webMedian: 350000, unverified: ["가랑이"] });
    expect(s.score).toBe(1);
    expect(s.hint).toBe("가랑이 부위를 사진이나 체크리스트로 확인하면 한 칸 올라가요");
  });
  it("웹 호가만 → 2칸", () =>
    expect(confidenceScore({ median: 100000, baseSource: "ask", realCount: 0, gradeRange: ["B"] }).score).toBe(2));
  it("실거래 3건(0.5점)은 내림 → 3칸", () =>
    expect(confidenceScore({ ...base, realCount: 3, gradeRange: ["B"], level: "line" }).score).toBe(3));
  it("칸 수에 따라 범위 폭이 달라진다 (5칸 ±8%)", () => {
    const r = priceCalc({ ...base, realCount: 6, gradeRange: ["A"], category: "스트리트·스포츠", level: "lot" });
    expect(r.sell!.low).toBe(138000);   // 150,000 × 0.92
    expect(r.sell!.high).toBe(162000);  // 150,000 × 1.08
  });
});

describe("priceCalc: 살 때 = 지금 시세 기준 + 게이지 보정 (12-03)", () => {
  it("웹 시세가 오면 웹 중앙값 기준: 130,000 × 0.85 × 0.9 = 99,450 → × 0.56 − 3,800 → 51,000", () => {
    const r = priceCalc({ median: 115000, baseSource: "real", realCount: 12, gradeRange: ["B"], category: "스트리트·스포츠", webMedian: 130000 });
    expect(r.buy?.base).toBe("web");
    expect(r.buy?.max).toBe(51000);
    expect(r.buy?.formula).toContain("웹 시세 중앙값 130,000원");
  });
  it("게이지 2칸 이하면 보수적 판매가를 10% 더 낮춘다", () => {
    const r = priceCalc({ median: 100000, baseSource: "ask", realCount: 0, gradeRange: ["A"], category: "스트리트·스포츠" });
    expect(r.score.score).toBeLessThanOrEqual(2);
    // 100,000 × A 1.0 × (1 − 범위 18~20%) × 0.9 → 게이지 문구 포함
    expect(r.buy?.formula).toContain("−10%");
    expect(r.buy!.conservative).toBeLessThan(82000);
  });
});

describe("팔 때 = 웹 시세 기준 (12-03)", () => {
  const ask = (price: number) => ({ price, type: "ask" as const });
  const sold = (price: number) => ({ price, type: "real" as const });
  it("판매완료 3건 이상이면 판매완료 중앙값 × 등급 배수", () => {
    const input = webPriceInput([sold(80000), sold(90000), sold(100000), ask(150000)], { verified: true, gradeRange: ["B"], category: null });
    expect(input.baseSource).toBe("web-sold");
    const r = priceCalc(input);
    expect(r.sell?.value).toBe(77000); // 90,000 × 0.85 = 76,500 → 77,000
    expect(r.sell?.formula).toContain("웹 판매완료 3건 중앙값");
    expect(r.score.parts.match).toBe(2);
  });
  it("판매완료가 부족하면 판매 중 중앙값 × 호가 보정 0.9", () => {
    const input = webPriceInput([ask(100000), ask(110000), ask(120000), ask(130000), ask(140000)], { verified: true, gradeRange: ["A"], category: null });
    expect(input.baseSource).toBe("web-ask");
    const r = priceCalc(input);
    expect(r.sell?.value).toBe(108000); // 120,000 × 0.9 × A 1.0
    expect(r.warnings.some((x) => x.includes("판매 중 가격을 10% 낮춰"))).toBe(true);
    expect(r.score.parts.match).toBe(1);
  });
  it("웹 시세가 없으면 가격을 내지 않는다", () => {
    expect(priceCalc(webPriceInput([], { verified: false, gradeRange: ["A"], category: null })).sell).toBeNull();
  });
  it("출처가 확인되지 않으면 게이지 ④칸이 빠진다", () => {
    const r = priceCalc(webPriceInput([ask(100000), ask(110000), ask(120000)], { verified: false, gradeRange: ["A"], category: null }));
    expect(r.score.parts.webAgree).toBe(0);
  });
});

