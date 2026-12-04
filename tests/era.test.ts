import { describe, it, expect } from "vitest";
import { normalizeEra, exactYear } from "../lib/tools/era";

describe("normalizeEra: 연대 표기", () => {
  it("여러 표기를 90s 형식으로", () => {
    expect(normalizeEra("1990s", "케어택 날짜 코드").era).toBe("90s");
    expect(normalizeEra("1994", "케어택 날짜 코드").era).toBe("90s");
    expect(normalizeEra("90년대", "USA 생산 택").era).toBe("90s");
    expect(normalizeEra("2000s", "택 디자인").era).toBe("00s");
    expect(normalizeEra("00s", "택 디자인").era).toBe("00s");
    expect(normalizeEra("2010년대", "택 디자인").era).toBe("10s");
    expect(normalizeEra("80's", "싱글 스티치").era).toBe("80s");
  });
  it("근거가 없으면 비운다", () => {
    expect(normalizeEra("1990s", "")).toEqual({ era: "", eraBasis: "", eraEstimated: false, year: "" });
    expect(normalizeEra("", "추정: 택 디자인").era).toBe("");
    expect(normalizeEra("vintage", "택").era).toBe("");
  });
  it("추정 근거는 표시를 따로 한다", () => {
    expect(normalizeEra("1990s", "추정: 택 디자인")).toEqual({ era: "90s", eraBasis: "택 디자인", eraEstimated: true, year: "" });
    expect(normalizeEra("1990s", "케어택 날짜 코드").eraEstimated).toBe(false);
  });
});

describe("정확한 생산 연도 (택)", () => {
  it("케어택 코드·연월 표기 → 연도", () => {
    expect(exactYear("케어택 0114")).toBe("2014");
    expect(exactYear("1097")).toBe("1997");
    expect(exactYear("97년 10월")).toBe("1997");
    expect(exactYear("2014년 1월")).toBe("2014");
    expect(exactYear("90년대")).toBe("");
    expect(exactYear("1990s")).toBe("");
  });
  it("연대와 맞을 때만 연도를 붙인다", () => {
    expect(normalizeEra("2010s", "케어택 0114").year).toBe("2014");
    expect(normalizeEra("1990s", "케어택 0114").year).toBe("");
    expect(normalizeEra("1990s", "추정: 케어택 0194").year).toBe("");
  });
});
