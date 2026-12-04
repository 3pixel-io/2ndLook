import { describe, it, expect } from "vitest";
import { parseListings, priceOf } from "../lib/tools/webParse";

describe("webParse: 검색 답변을 코드로 읽기", () => {
  it("통화가 숫자 앞에 오는 표기 (12-04 번개장터 글로벌)", () => {
    expect(priceOf("번개장터 | USD 185.7 | 판매중")).toBe(259980);
    expect(priceOf("KRW 230,000")).toBe(230000);
    expect(priceOf("₩230,000")).toBe(230000);
    expect(priceOf("JPY 8,500")).toBe(76500);
    expect(priceOf("후루츠패밀리 | - | 판매완료 | - | 슈프림 핀업 치노 팬츠")).toBeNull();
  });
  it("5번째 칸 상품명을 읽는다", () => {
    expect(parseListings("번개장터 | 85,000원 | 판매중 | - | 리바이스 501 USA 32")[0].title).toBe("리바이스 501 USA 32");
  });
  it("일본 판매글: 円 가격과 売り切れ", () => {
    expect(priceOf("メルカリ | 8,500円 | 판매중")).toBe(76500);
    const [x] = parseListings("メルカリ | 10,000円 | 売り切れ | - | リーバイス 501");
    expect(x).toMatchObject({ price: 90000, type: "real", platform: "メルカリ" });
  });
  it("가격 표기", () => {
    expect(priceOf("85,000원")).toBe(85000);
    expect(priceOf("8.5만원")).toBe(85000);
    expect(priceOf("$45")).toBe(63000);
    expect(priceOf("45달러")).toBe(63000);
    expect(priceOf("¥3,000")).toBe(27000);
    expect(priceOf("가격 없음")).toBeNull();
  });
  it("한 줄 형식 → 판매글, 출처 번호는 구글 출처 문장과 맞춰 붙인다", () => {
    const text = "번개장터 | 85,000원 | 판매중 | - | 리바이스 501 USA 32\n- eBay | $60 | 판매완료 | 2026-11-02 | Levi's 501 USA\n설명 문장은 건너뜀 90,000원\n후루츠패밀리 | 9만원 | 판매중 | 2026.10.5 | 501";
    const supports = [{ segment: { text: "eBay | $60 | 판매완료 | 2026-11-02" }, groundingChunkIndices: [3] }];
    const r = parseListings(text, supports);
    expect(r).toEqual([
      { price: 85000, type: "ask", platform: "번개장터", date: null, source: null, title: "리바이스 501 USA 32" },
      { price: 84000, type: "real", platform: "eBay", date: "2026-11-02", source: 3, title: "Levi's 501 USA" },
      { price: 90000, type: "ask", platform: "후루츠패밀리", date: "2026-10-05", source: null, title: "501" },
    ]);
  });
  it("없음이면 빈 목록", () => expect(parseListings("없음")).toEqual([]));
});
