import { describe, it, expect } from "vitest";
import { normalizeEra } from "../lib/tools/era";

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
    expect(normalizeEra("1990s", "")).toEqual({ era: "", eraBasis: "", eraEstimated: false });
    expect(normalizeEra("", "추정: 택 디자인").era).toBe("");
    expect(normalizeEra("vintage", "택").era).toBe("");
  });
  it("추정 근거는 표시를 따로 한다", () => {
    expect(normalizeEra("1990s", "추정: 택 디자인")).toEqual({ era: "90s", eraBasis: "택 디자인", eraEstimated: true });
    expect(normalizeEra("1990s", "케어택 날짜 코드").eraEstimated).toBe(false);
  });
});
