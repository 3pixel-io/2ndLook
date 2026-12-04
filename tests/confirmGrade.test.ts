import { describe, it, expect } from "vitest";
import { confirmGrade, areaOf } from "../lib/tools/confirmGrade";
import type { PriceInput } from "../lib/tools/priceCalc";

const priceInput: PriceInput = { median: 100000, baseSource: "real", realCount: 6, gradeRange: ["B", "C"], category: null, level: "line", unverified: ["가랑이 안쪽"] };
const moderate = { photo: 2, area: "밑단", kind: "해짐", severity: "Moderate" as const, note: "밑단 해짐" };

describe("confirmGrade: 체크리스트로 등급 확정", () => {
  it("깨끗해요 → 범위가 위쪽 등급으로 확정, 판매글에는 하자 없음으로만 표시", () => {
    const r = confirmGrade({ defects: [moderate], unverified: ["가랑이 안쪽"], fadeTag: null, answers: { "가랑이 안쪽": "ok" }, priceInput });
    expect(r.grade.range).toEqual(["B"]);
    expect(r.unverified).toEqual([]);
    expect(r.price.score.parts.graded).toBe(1);
    expect(r.texts.disclosure).not.toContain("가랑이 안쪽"); // 확인된 부위는 따로 적지 않는다 (요약만)
    expect(r.texts.disclosure).not.toContain("판매자");
    expect(r.warnings.some((w) => w.includes("판매자 체크"))).toBe(true);
  });
  it("구멍·찢어짐·수선 → Fair 하자로 들어가 C 확정", () => {
    const r = confirmGrade({ defects: [moderate], unverified: ["가랑이 안쪽"], fadeTag: null, answers: { "가랑이 안쪽": "Fair" }, priceInput });
    expect(r.grade.range).toEqual(["C"]);
    expect(r.defects.at(-1)).toMatchObject({ photo: 0, area: "가랑이", severity: "Fair" });
  });
  it("답하지 않은 부위는 미확인으로 남아 범위 유지", () => {
    const r = confirmGrade({ defects: [], unverified: ["가랑이 안쪽", "밑단 안쪽"], fadeTag: null, answers: { "가랑이 안쪽": "ok" }, priceInput });
    expect(r.grade.range).toEqual(["S", "A"]);
    expect(r.unverified).toEqual(["밑단 안쪽"]);
  });
  it("미확인 문구에서 부위 이름 찾기", () => {
    expect(areaOf("겨드랑이 봉제선")).toBe("겨드랑이");
    expect(areaOf("뒷면 전체")).toBe("원단 전체");
    expect(areaOf("뭔가 다른 곳")).toBe("기타");
  });
});
