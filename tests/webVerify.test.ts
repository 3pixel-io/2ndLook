import { describe, it, expect } from "vitest";
import { siteKey, platformKey, verifyWebItems } from "../lib/tools/webVerify";

const item = (price: number, platform: string, url?: string) => ({ price, type: "ask" as const, platform, url, date: null });

describe("webVerify: 웹 시세 출처 검증", () => {
  it("주소 → 사이트 키", () => {
    expect(siteKey("https://m.bunjang.co.kr/products/123")).toBe("bunjang");
    expect(siteKey("www.ebay.com")).toBe("ebay");
    expect(siteKey("fruitsfamily.com")).toBe("fruitsfamily");
    expect(siteKey("https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc")).toBeNull();
    expect(siteKey("러셀 후드집업 - 번개장터")).toBeNull();
    expect(platformKey("번개장터")).toBe("bunjang");
  });
  it("검색 출처가 안 오면 알려진 중고 플랫폼 가격만 '출처 미확인'으로 남긴다", () => {
    const r = verifyWebItems([item(50000, "번개장터"), item(70000, "개인 블로그")], []);
    expect(r.items.map((x) => x.price)).toEqual([50000]);
    expect(r.loose).toBe(true);
    expect(r.grounded).toBe(false);
  });
  it("검색에서 본 사이트의 가격만 남긴다", () => {
    const chunks = [{ web: { uri: "https://vertexaisearch.cloud.google.com/x", title: "bunjang.co.kr" } }];
    const r = verifyWebItems([item(50000, "번개장터", "https://m.bunjang.co.kr/p/1"), item(60000, "eBay", "https://www.ebay.com/itm/2")], chunks);
    expect(r.items.map((x) => x.price)).toEqual([50000]);
    expect(r.dropped).toBe(1);
  });
  it("중복과 동떨어진 가격(중앙값의 1/3 미만, 3배 초과)을 버린다", () => {
    const chunks = [{ web: { domain: "bunjang.co.kr" } }];
    const list = [50000, 50000, 55000, 60000, 65000, 5000, 400000].map((p, i) => item(p, "번개장터", `https://m.bunjang.co.kr/p/${p === 50000 ? 1 : i}`));
    const r = verifyWebItems(list, chunks);
    expect(r.items.map((x) => x.price).sort((a, b) => a - b)).toEqual([50000, 55000, 60000, 65000]);
  });
});
