import { describe, it, expect } from "vitest";
import { priceCalc, confidenceOf, arrivalPrice } from "../lib/tools/priceCalc";

describe("priceCalc: PRD 8장 리포트 예시", () => {
  // 그 외 카테고리 기준 (배수 B 0.85)
  const out = priceCalc({
    median: 115000, baseSource: "real", realCount: 12, gradeRange: ["B"], category: "스트리트·스포츠",
  });
  it("판매 추천가 = 115,000 × 0.85 = 97,750 → 98,000", () => expect(out.sell?.value).toBe(98000));
  it("최대 매입가 = 98,000 × (1 − 0.44) − 3,800 = 51,080 → 51,000", () => expect(out.buy?.max).toBe(51000));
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
  it("실거래와 웹 30% 이상 차이 → 낮음", () =>
    expect(confidenceOf({ median: 100000, baseSource: "real", realCount: 10, gradeRange: ["A"], webMedian: 140000 })).toBe("low"));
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
  it("같은 LOT 거래 없이 기본 모델로 계산하면 high가 되지 않는다", () => {
    expect(confidenceOf({ median: 104000, baseSource: "real", realCount: 5, gradeRange: ["B"], level: "line", lotMissed: true })).toBe("medium");
  });
});
