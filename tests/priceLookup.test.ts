import { describe, it, expect } from "vitest";
import { priceLookup, modelCodes, normBrand, median } from "../lib/tools/priceLookup";
import type { Trade } from "../lib/types";

const t = (name: string, price: number, extra: Partial<Trade> = {}): Trade => ({
  date: "2026-06-01", name, brand: "Levis", category: "데님·워크·밀리터리", price, status: "판매완료", ...extra,
});

const trades: Trade[] = [
  t("리바이스 501 usa 90s 연청 w34", 79000, { date: "2026-02-01" }),
  t("리바이스 501 usa 36x30 연청", 90000, { date: "2026-04-01" }),
  t("리바이스 501 usa 36x30 연청", 124000, { date: "2026-04-10" }),
  t("리바이스 501 usa 97년 3월 33x36", 94000, { date: "2026-08-16" }),
  t("리바이스 501 흑청 diss usa", 144000, { date: "2026-04-10" }),
  t("리바이스 501 usa 91년 08월 흑청 33x32", 220000, { date: "2026-08-19" }),
  t("리바이스 501 90s usa 흑청 w34", 130000, { date: "2026-10-09" }),
  t("리바이스 501 usa 이상치 테스트", 20000, { date: "2026-10-30" }),          // 0.5배 미만 → 제거
  t("리바이스 501 재고", 99000, { status: "재고" }),                           // 판매완료 아님 → 제외
  t("리바이스 550 usa", 70000),                                                // 다른 라인
  t("칼하트 B11 MOS 36x30", 89000, { brand: "Carhartt" }),
];

describe("보조 함수", () => {
  it("modelCodes: 숫자 들어간 모델 코드만", () => {
    expect(modelCodes("B11 Carpenter Pant")).toEqual(["b11"]);
    expect(modelCodes("501xx")).toEqual(["501xx"]);
    expect(modelCodes("Carpenter")).toEqual([]);
  });
  it("normBrand: 별칭과 기호 처리", () => {
    expect(normBrand("Levi's")).toBe("levis");
    expect(normBrand("리바이스")).toBe("levis");
    expect(normBrand("Russell Athletic")).toBe("russell");
  });
  it("median: 짝수·홀수·빈 배열", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("priceLookup", () => {
  it("라인(501)으로 찾고, 재고·다른 라인 제외, 이상치 제거", () => {
    const r = priceLookup(trades, { brand: "Levi's", line: "501" });
    expect(r.level).toBe("line");
    // 처음 중앙값 109,000 → 20,000원(0.5배 미만)과 220,000원(2배 초과) 제거
    expect(r.removed).toBe(2);
    expect(r.count).toBe(6);
    expect(r.median).toBe(109000);
    expect(r.category).toBe("데님·워크·밀리터리");
  });
  it("최근 거래 5건을 날짜 내림차순으로", () => {
    const r = priceLookup(trades, { brand: "Levis", line: "501" });
    expect(r.samples).toHaveLength(5);
    expect(r.samples[0].date).toBe("2026-10-09");
  });
  it("색상(black) 3건 이상이면 흑청으로 좁힘", () => {
    const r = priceLookup(trades, { brand: "Levis", line: "501", color: "black" });
    expect(r.colorMatched).toBe(true);
    expect(r.count).toBe(3);
    expect(r.median).toBe(144000);
  });
  it("색상이 3건 미만이면 좁히지 않음", () => {
    const r = priceLookup(trades, { brand: "Levis", line: "501", color: "red" });
    expect(r.colorMatched).toBe(false);
  });
  it("라인 코드가 없으면 브랜드 수준으로", () => {
    const r = priceLookup(trades, { brand: "Carhartt", line: "Carpenter" });
    expect(r.level).toBe("brand");
    expect(r.median).toBe(89000);
  });
  it("모델 코드가 없으면 품목 단어(후드집업)로 찾음", () => {
    const rs: Trade[] = [
      t("러셀 90s 후드집업 네이비 L", 114000, { brand: "Russell", category: "스트리트·스포츠" }),
      t("러셀 90s 후드집업 블랙 XL", 164000, { brand: "Russell", category: "스트리트·스포츠" }),
      t("러셀 맨투맨 그레이", 40000, { brand: "Russell", category: "스트리트·스포츠" }),
    ];
    const r = priceLookup(rs, { brand: "Russell Athletic", line: "후드집업" });
    expect(r.level).toBe("line");
    expect(r.count).toBe(2);
  });
  it("모르는 브랜드 → none, 중앙값 null", () => {
    const r = priceLookup(trades, { brand: "Nike" });
    expect(r.level).toBe("none");
    expect(r.median).toBeNull();
    expect(r.count).toBe(0);
  });
});
