import { describe, it, expect } from "vitest";
import { relevant, toItems } from "../lib/tools/ebay";

const s = (title: string, value: string, currency = "USD", url = "https://www.ebay.com/itm/1") => ({ title, price: { value, currency }, itemWebUrl: url });

describe("eBay 결과 정리", () => {
  it("브랜드가 제목에 있는 것만 (기호·대소문자 무시)", () => {
    expect(relevant("Vintage LEVIS 501 Jeans USA", "Levi's")).toBe(true);
    expect(relevant("Wrangler 13MWZ jeans", "Levi's")).toBe(false);
    expect(relevant("Homme Plisse ISSEY MIYAKE pants", "Issey Miyake")).toBe(true);
  });
  it("달러를 원화로, 링크 없거나 모르는 통화는 뺀다", () => {
    const out = toItems([s("Levis 501", "50"), s("Levis 501", "40", "KRW"), { title: "Levis 501", price: { value: "30", currency: "USD" } }], "Levi's");
    expect(out).toHaveLength(1);
    expect(out[0].price).toBe(70000);
    expect(out[0].amount).toBe("$50");
  });
  it("중앙값의 3배 넘는 가격은 다른 물건으로 본다", () => {
    const out = toItems(["40", "45", "50", "55", "500"].map((v) => s("Levis 501", v)), "Levi's");
    expect(out.map((x) => x.amount)).not.toContain("$500");
  });
});
