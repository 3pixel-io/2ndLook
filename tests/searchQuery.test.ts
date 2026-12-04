import { describe, it, expect } from "vitest";
import { cleanName, broadenQuery, withEra, keyTokens, relevantTitle } from "../lib/tools/searchQuery";

describe("cleanName: 상품명 → 검색어", () => {
  it("홍보 문구·기호를 뺀다", () => {
    expect(cleanName("[급처] 리바이스 501 정품!! 90s USA")).toBe("리바이스 501 90s USA");
    expect(cleanName("러셀 애슬레틱 하프집업 택포 네고가능")).toBe("러셀 애슬레틱 하프집업");
    expect(cleanName("칼하트 디트로이트 자켓 S급 ★희귀★")).toBe("칼하트 디트로이트 자켓");
  });
  it("평범한 상품명은 그대로", () => {
    expect(cleanName("Levi's 517 orange tab")).toBe("Levi's 517 orange tab");
  });
});

describe("broadenQuery: 0건일 때 넓힌 검색어", () => {
  it("모델 코드와 색을 뺀다", () => {
    expect(broadenQuery("Homme Plisse Issey Miyake ML-P01 black")).toBe("Homme Plisse Issey Miyake");
    expect(broadenQuery("Russell Athletic 후드집업 navy")).toBe("Russell Athletic 후드집업");
  });
  it("숫자만 있는 모델 번호는 남긴다", () => {
    expect(broadenQuery("Levi's 501 blue")).toBe("Levi's 501");
  });
  it("일본어 색 이름도 뺀다", () => {
    expect(broadenQuery("イッセイミヤケ ML-P01 ブラック")).toBe("イッセイミヤケ");
  });
});


describe("withEra: 연대를 검색어에", () => {
  const q = { ko: "리바이스 501", en: "Levi's 501", ja: "リーバイス 501" };
  it("언어별 표기로 붙인다", () => expect(withEra(q, "90s")).toEqual({ ko: "리바이스 501 90s", en: "Levi's 501 90s", ja: "リーバイス 501 90年代" }));
  it("이미 있으면 그대로, 연대가 없으면 그대로", () => {
    expect(withEra({ ...q, en: "Levi's 501 90s" }, "90s").en).toBe("Levi's 501 90s");
    expect(withEra(q, "")).toEqual(q);
  });
  it("1999년 이후 옷은 붙이지 않는다", () => {
    expect(withEra(q, "00s")).toEqual(q);
    expect(withEra(q, "10s")).toEqual(q);
    expect(withEra(q, "90s", "1999")).toEqual(q);
    expect(withEra(q, "90s", "1997").en).toBe("Levi's 501 90s");
  });
});

describe("상품명으로 다른 모델 거르기 (12-04)", () => {
  it("모델 번호 뽑기: 연대·연도는 빼고, 하이픈은 무시", () => {
    expect(keyTokens("501 90s 1997")).toEqual(["501"]);
    expect(keyTokens("Homme Plisse ML-P01")).toEqual(["mlp01"]);
    expect(keyTokens("후드집업")).toEqual([]);
  });
  it("모델 번호가 있으면 번호로, 없으면 브랜드로", () => {
    const brands = ["Levi's", "리바이스", "リーバイス"];
    expect(relevantTitle("리바이스 501 USA 32", ["501"], brands)).toBe(true);
    expect(relevantTitle("Levi's 505 jeans", ["501"], brands)).toBe(false);
    expect(relevantTitle("LEVIS501 made in usa", ["501"], brands)).toBe(true);
    expect(relevantTitle("챔피온 리버스위브", [], ["Russell", "러셀"])).toBe(false);
    expect(relevantTitle(null, ["501"], brands)).toBe(true); // 상품명을 못 읽었으면 남긴다
  });
});
