import { describe, it, expect } from "vitest";
import { lowestAsk } from "../lib/tools/lowestPrice";

const it_ = (price: number, type: "real" | "ask", url?: string) => ({ price, type, platform: "번개장터", url });

describe("lowestAsk: 지금 살 수 있는 최저가", () => {
  it("판매 중이고 링크 있는 판매글 중 최저가 (판매완료·링크 없는 글 제외)", () => {
    const r = lowestAsk([it_(40000, "real", "u0"), it_(50000, "ask"), it_(70000, "ask", "u1"), it_(80000, "ask", "u2"), it_(90000, "ask", "u3"), it_(100000, "ask", "u4")], 85000);
    expect(r?.best.price).toBe(70000);
    expect(r?.next.map((x) => x.price)).toEqual([80000, 90000]);
    expect(r?.verdict).toBe("싸게 사는 편"); // 70,000 / 85,000 = 0.82
  });
  it("중앙값의 절반 미만이면 의심 표시", () => {
    const r = lowestAsk([it_(30000, "ask", "u"), it_(90000, "ask", "u2"), it_(100000, "real", "u3")]);
    expect(r?.suspicious).toBe(true);
  });
  it("살 수 있는 판매글이 없으면 null", () => {
    expect(lowestAsk([it_(50000, "real", "u"), it_(60000, "ask")])).toBeNull();
  });
});

describe("후루츠패밀리는 최저가 후보에서 제외 (12-04)", () => {
  it("팔린 글도 검색에 남아 상태를 알 수 없어서 빼고, 다음 최저가를 고른다", () => {
    const r = lowestAsk([
      { price: 50000, type: "ask", platform: "후루츠패밀리", url: "https://fruitsfamily.com/product/1" },
      { price: 70000, type: "ask", platform: "번개장터", url: "https://m.bunjang.co.kr/products/1" },
    ]);
    expect(r?.best.platform).toBe("번개장터");
    expect(r?.median).toBe(60000); // 중앙값 계산에는 그대로 들어간다
  });
});
