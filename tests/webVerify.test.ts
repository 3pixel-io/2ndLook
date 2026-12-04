import { describe, it, expect } from "vitest";
import { siteKey, platformKey, verifyWebItems, attachSources } from "../lib/tools/webVerify";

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

describe("attachSources: 2단계 정리 결과에 구글 출처 링크 붙이기", () => {
  const chunks = [{ web: { uri: "https://vertexaisearch.cloud.google.com/r/a", title: "bunjang.co.kr" } }, { web: { uri: "https://vertexaisearch.cloud.google.com/r/b", title: "ebay.com" } }];
  it("출처 번호가 맞으면 구글 출처 링크, 틀리면 링크 없이(사이트가 출처에 있을 때만)", () => {
    const r = attachSources([{ price: 50000, type: "ask", platform: "번개장터", source: 0 }, { price: 60000, type: "real", platform: "eBay", source: 9 }, { price: 70000, type: "ask", platform: "개인 블로그", source: 9 }], chunks);
    expect(r.items).toEqual([
      { price: 50000, type: "ask", platform: "번개장터", url: "https://vertexaisearch.cloud.google.com/r/a", date: null },
      { price: 60000, type: "real", platform: "eBay", url: undefined, date: null },
    ]);
    expect(r.loose).toBe(false);
  });
  it("출처 번호가 하나도 없으면 알려진 플랫폼만 링크 없이 '출처 미확인'", () => {
    const r = attachSources([{ price: 50000, platform: "후루츠패밀리", source: null }, { price: 70000, platform: "개인 블로그" }], []);
    expect(r.items.map((x) => x.price)).toEqual([50000]);
    expect(r.items[0].url).toBeUndefined();
    expect(r.loose).toBe(true);
  });
  it("출처 번호가 없어도 플랫폼이 검색 출처 사이트에 있으면 링크 없이 계산에 넣는다", () => {
    const r = attachSources([{ price: 50000, platform: "번개장터", source: 0 }, { price: 52000, platform: "번개장터", source: null }, { price: 60000, platform: "크림", source: null }], chunks);
    expect(r.items.map((x) => [x.price, x.url ?? null])).toEqual([[50000, "https://vertexaisearch.cloud.google.com/r/a"], [52000, null]]);
    expect(r.loose).toBe(false);
  });
});

describe("판매완료 표시 (12-04)", () => {
  it("구글 출처 제목이나 상품명에 판매완료가 있으면 판매중으로 적혔어도 판매완료로", async () => {
    const { attachSources } = await import("../lib/tools/webVerify");
    const chunks = [{ web: { uri: "https://m.bunjang.co.kr/products/1", title: "[판매완료] 슈프림 핀업 치노 | 번개장터" } }, { web: { uri: "https://m.bunjang.co.kr/products/2", title: "슈프림 치노 | 번개장터" } }];
    const r = attachSources([
      { price: 200000, type: "ask", platform: "번개장터", source: 0 },
      { price: 210000, type: "ask", platform: "번개장터", source: 1 },
      { price: 220000, type: "ask", platform: "번개장터", source: 1, title: "Supreme chino SOLD OUT" },
    ], chunks);
    expect(r.items.map((x) => x.type)).toEqual(["real", "ask", "real"]);
  });
});
