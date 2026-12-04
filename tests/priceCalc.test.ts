import { describe, it, expect } from "vitest";
import { priceCalc, confidenceOf, confidenceScore, arrivalPrice, webPriceInput, roundWeb, isDomestic } from "../lib/tools/priceCalc";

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

describe("웹 가격 흔들림 줄이기 (12-04)", () => {
  const ask = (price: number) => ({ price, type: "ask" as const });
  it("반올림: 10만원 이하 5천원, 그 위 1만원", () => {
    expect(roundWeb(87000)).toBe(85000);
    expect(roundWeb(88000)).toBe(90000);
    expect(roundWeb(134000)).toBe(130000);
  });
  it("판매글 한두 개가 바뀌어도 적정가가 같다", () => {
    const a = priceCalc(webPriceInput([ask(90000), ask(95000), ask(100000), ask(105000), ask(110000), ask(300000)], { verified: true, gradeRange: ["A"], category: null }));
    const b = priceCalc(webPriceInput([ask(88000), ask(95000), ask(100000), ask(105000), ask(112000), ask(40000)], { verified: true, gradeRange: ["A"], category: null }));
    expect(a.sell?.value).toBe(b.sell?.value);
  });
});

describe("팔 때 = 웹 시세 기준 (12-03)", () => {
  const ask = (price: number) => ({ price, type: "ask" as const });
  const sold = (price: number) => ({ price, type: "real" as const });
  it("판매완료 3건 이상이면 판매완료 중앙값 × 등급 배수", () => {
    const input = webPriceInput([sold(80000), sold(90000), sold(100000), ask(150000)], { verified: true, gradeRange: ["B"], category: null });
    expect(input.baseSource).toBe("web-sold");
    const r = priceCalc(input);
    // 판매완료 80·90·100 + 판매 중 150×0.9=135 → 중앙값 95,000 × B 0.85 = 80,750 → 80,000
    expect(r.sell?.value).toBe(80000);
    expect(r.sell?.rangeOnly).toBe(true); // 웹 4건 → 범위로만
    expect(r.sell?.formula).toContain("판매완료 3 · 판매 중 1×0.9");
    expect(r.score.parts.match).toBe(2);
  });
  it("판매완료가 부족하면 판매 중 중앙값 × 호가 보정 0.9", () => {
    const input = webPriceInput([ask(100000), ask(110000), ask(120000), ask(130000), ask(140000)], { verified: true, gradeRange: ["A"], category: null });
    expect(input.baseSource).toBe("web-ask");
    const r = priceCalc(input);
    expect(r.sell?.value).toBe(110000); // 양 끝 빼고 [11,12,13]만 → 120,000 × 0.9 = 108,000 → 1만원 단위 110,000
    expect(r.sell?.rangeOnly).toBe(false);
    expect(r.sell?.formula).toContain("양 끝 2건 제외");
    expect(r.warnings.some((x) => x.includes("10% 낮춰"))).toBe(true);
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


describe("웹 적정가 보정 A·B·C (12-04, 슈프림 핀업 치노 사례)", () => {
  const it8 = [
    { price: 230356, type: "ask" as const, platform: "번개장터" }, { price: 210000, type: "ask" as const, platform: "eBay" },
    { price: 140000, type: "ask" as const, platform: "Poshmark" }, { price: 245000, type: "ask" as const, platform: "Poshmark" },
    { price: 93800, type: "ask" as const, platform: "Poshmark" }, { price: 288000, type: "real" as const, platform: "ラクマ" },
    { price: 313200, type: "real" as const, platform: "ラクマ" }, { price: 141300, type: "real" as const, platform: "ラクマ" },
  ];
  it("A. 판매완료·판매 중을 같이 써서 판매완료 3건에 끌려가지 않는다 (예전 330,000원 → 230,000원)", () => {
    const r = priceCalc(webPriceInput(it8, { verified: true, gradeRange: ["S"], category: null }));
    expect(r.sell?.value).toBe(230000); // 12-04 국내 1건이라 해외 배율은 그대로 → 중앙값 198,160 × S 1.15
  });
  it("B. 국내 판매글이 3건 이상이면 국내만", () => {
    const items = [...it8, { price: 200000, type: "ask" as const, platform: "후루츠패밀리" }, { price: 220000, type: "real" as const, platform: "번개장터" }];
    const input = webPriceInput(items, { verified: true, gradeRange: ["A"], category: null });
    expect(input.web?.domesticOnly).toBe(true);
    expect(input.web?.count).toBe(3);
    expect(priceCalc(input).warnings.some((x) => x.includes("해외 가격 7건"))).toBe(true);
    expect(isDomestic("eBay")).toBe(false);
    expect(isDomestic("당근")).toBe(true);
  });
  it("C. 가격이 넓게 퍼져 있으면 게이지 한 칸 감점", () => {
    const tight = [100, 105, 110, 115].map((k) => ({ price: k * 1000, type: "real" as const }));
    const wide = [60, 80, 140, 200].map((k) => ({ price: k * 1000, type: "real" as const })); // 하위 25% 75,000 · 상위 25% 155,000
    const a = priceCalc(webPriceInput(tight, { verified: true, gradeRange: ["A"], category: null }));
    const b = priceCalc(webPriceInput(wide, { verified: true, gradeRange: ["A"], category: null }));
    expect(a.score.score).toBe(4);
    expect(b.score.score).toBe(3);
    expect(b.score.reasons.some((x) => x.includes("가격 차이가 커요"))).toBe(true);
  });
});

describe("내 같은 모델 실거래를 기준점으로 (12-04 D안)", () => {
  const sold = (k: number) => ({ price: k * 1000, type: "real" as const });
  const ledger = { count: 4, median: 222600, level: "line" as const };
  it("웹과 반반: 웹이 흔들려도 적정가는 절반만 움직인다", () => {
    const o = { verified: true, gradeRange: ["A"] as ("A")[], category: null, ledger };
    const lo = priceCalc(webPriceInput([180, 180, 180].map(sold), o)).sell!.value;
    const hi = priceCalc(webPriceInput([260, 260, 260].map(sold), o)).sell!.value;
    expect([lo, hi]).toEqual([200000, 240000]); // 웹만이면 180,000 ↔ 260,000
    expect(priceCalc(webPriceInput([180, 180, 180].map(sold), o)).sell!.formula).toContain("내 실거래 4건");
  });
  it("3건 미만이면 쓰지 않는다", () => {
    const r = priceCalc(webPriceInput([180, 180, 180].map(sold), { verified: true, gradeRange: ["A"], category: null, ledger: { ...ledger, count: 2 } }));
    expect(r.sell!.value).toBe(180000);
  });
  it("웹이 0건이면 장부만으로", () => {
    const input = webPriceInput([], { verified: false, gradeRange: ["A"], category: null, ledger });
    expect(input.baseSource).toBe("real");
    expect(priceCalc(input).sell!.value).toBe(220000);
  });
});

describe("판매글이 너무 적으면 적정가를 내지 않는다 (12-04)", () => {
  it("2건이면 가격 없음 + 안내", () => {
    const r = priceCalc(webPriceInput([{ price: 30000, type: "ask" }, { price: 40000, type: "ask" }], { verified: true, gradeRange: ["A"], category: null }));
    expect(r.sell).toBeNull();
    expect(r.warnings[0]).toContain("2건뿐이라");
  });
  it("2건이어도 같은 모델 장부 3건 이상이면 장부로", () => {
    const r = priceCalc(webPriceInput([{ price: 30000, type: "ask" }, { price: 40000, type: "ask" }], { verified: true, gradeRange: ["A"], category: null, ledger: { count: 4, median: 200000, level: "line" } }));
    expect(r.sell?.value).toBe(200000);
  });
});

describe("해외 가격 보정 (12-04)", () => {
  const f5 = [[300000, "real", "ラクマ"], [280000, "real", "メルカリ"], [290000, "ask", "メルカリ"], [250000, "ask", "eBay"], [260000, "ask", "eBay"]]
    .map(([price, type, platform]) => ({ price: price as number, type: type as "real" | "ask", platform: platform as string }));
  it("해외만이면 그대로(1.0) 쓰고 게이지 한 칸 감점 (12-04 판매자 결정)", () => {
    const r = priceCalc(webPriceInput(f5, { verified: true, gradeRange: ["S"], category: null }));
    expect(r.sell?.value).toBe(300000); // 중앙값 261,000 × S 1.15
    expect(r.sell?.formula).toContain("해외 5건(그대로)");
    expect(r.score.reasons).toContain("국내 판매글 없이 해외 가격만으로 계산했어요");
  });
  it("플랫폼 이름을 모르면 보정하지 않는다", () => {
    const r = priceCalc(webPriceInput([100, 110, 120].map((k) => ({ price: k * 1000, type: "real" as const })), { verified: true, gradeRange: ["A"], category: null }));
    expect(r.sell?.value).toBe(110000);
  });
});

describe("한 곳에서만 나온 소수 판매글 (12-04)", () => {
  const j4 = [300, 280, 290, 260].map((k) => ({ price: k * 1000, type: "real" as const, platform: "メルカリ" }));
  it("한 플랫폼 4건이어도 가격은 내고, 게이지 이유에 표시 (12-04 판매자 결정)", () => {
    const r = priceCalc(webPriceInput(j4, { verified: true, gradeRange: ["S"], category: null }));
    expect(r.sell).not.toBeNull();
    expect(r.score.reasons).toContain("판매글이 한 곳에서만 나왔어요");
  });
  it("다른 곳이 1건이라도 섞이면 낸다", () => {
    const r = priceCalc(webPriceInput([...j4, { price: 250000, type: "ask", platform: "eBay" }], { verified: true, gradeRange: ["S"], category: null }));
    expect(r.sell?.value).not.toBeNull();
  });
});

describe("국내 기준 (12-04 판매자 결정)", () => {
  it("국내 = 번개장터·후루츠·당근·헬로마켓·국내 쇼핑몰, 크림·해외는 아님", () => {
    for (const p of ["번개장터", "후루츠패밀리", "당근", "헬로마켓", "어반빈티지", "smartstore.naver.com"]) expect(isDomestic(p)).toBe(true);
    for (const p of ["크림", "웹", "eBay", "메르카리", "メルカリ", "그레일드"]) expect(isDomestic(p)).toBe(false);
  });
});

describe("해외 배율을 국내 가격에 맞춤 (12-04)", () => {
  const mk = (a: [number, "real" | "ask", string][]) => a.map(([price, type, platform]) => ({ price, type, platform }));
  const o = { verified: true, gradeRange: ["A" as const], category: null };
  it("국내 2건 이상이면 해외가 더 싸면 올린다 (최대 1.2)", () => {
    const r = priceCalc(webPriceInput(mk([[200000, "real", "번개장터"], [190000, "real", "후루츠패밀리"], [120000, "real", "eBay"], [130000, "real", "eBay"]]), o));
    expect(r.sell?.formula).toContain("×1.2(국내 기준 보정)");
  });
  it("국내 2건 이상이면 해외가 더 비싸면 내린다 (슈프림 일본)", () => {
    const r = priceCalc(webPriceInput(mk([[220000, "real", "번개장터"], [230000, "real", "당근"], [300000, "real", "メルカリ"], [310000, "real", "ラクマ"]]), o));
    expect(r.sell?.formula).toContain("×0.74(국내 기준 보정)");
  });
  it("국내 1건뿐이면 맞추지 않고 그대로 (1건이 해외 전체를 흔들지 않게)", () => {
    const r = priceCalc(webPriceInput(mk([[350000, "ask", "번개장터"], [250000, "real", "メルカリ"], [260000, "ask", "eBay"], [240000, "ask", "eBay"]]), o));
    expect(r.sell?.formula).toContain("해외 3건(그대로)");
  });
});

describe("국내 판매글 1~2건이면 참고가 (12-04 판매자 결정)", () => {
  it("국내 1건 × 0.9 참고가, 범위로 표시하고 게이지는 낮게", () => {
    const r = priceCalc(webPriceInput([{ price: 230000, type: "ask", platform: "번개장터" }], { verified: true, gradeRange: ["S"], category: null }));
    expect(r.sell?.formula).toContain("국내 판매글 1건 × 0.9 참고가");
    expect(r.sell?.rangeOnly).toBe(true);
    expect(r.score.score).toBe(1);
  });
  it("해외만 1~2건이면 여전히 내지 않는다", () => {
    expect(priceCalc(webPriceInput([{ price: 30000, type: "ask", platform: "eBay" }, { price: 40000, type: "ask", platform: "eBay" }], { verified: true, gradeRange: ["A"], category: null })).sell).toBeNull();
  });
});
