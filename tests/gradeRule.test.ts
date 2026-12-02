import { describe, it, expect } from "vitest";
import { gradeRule } from "../lib/tools/gradeRule";
import type { Defect, Severity } from "../lib/types";

const d = (severity: Severity, n = 1): Defect[] =>
  Array.from({ length: n }, (_, i) => ({ photo: i + 1, area: "소매 끝", kind: "기타", severity }));

describe("gradeRule: 기본 등급 (PRD 7.1)", () => {
  it("하자 0개 → S", () => expect(gradeRule([]).value).toBe("S"));
  it("Gentle 1개 → A", () => expect(gradeRule(d("Gentle")).value).toBe("A"));
  it("Gentle 2개 → A", () => expect(gradeRule(d("Gentle", 2)).value).toBe("A"));
  it("Gentle 3개 → B", () => expect(gradeRule(d("Gentle", 3)).value).toBe("B"));
  it("Moderate 1개 → B", () => expect(gradeRule(d("Moderate")).value).toBe("B"));
  it("Moderate 3개 → B (12-01 확정: 4개부터 C)", () => expect(gradeRule(d("Moderate", 3)).value).toBe("B"));
  it("Moderate 4개 → C", () => expect(gradeRule(d("Moderate", 4)).value).toBe("C"));
  it("Fair 1개 → C", () => expect(gradeRule(d("Fair")).value).toBe("C"));
  it("Gentle 2 + Moderate 1 → B", () => expect(gradeRule([...d("Gentle", 2), ...d("Moderate")]).value).toBe("B"));
});

describe("gradeRule: 페이딩 태그", () => {
  it("Hard Faded + 하자 없음 → B (상한)", () => {
    const r = gradeRule([], [], "Hard Faded");
    expect(r.value).toBe("B");
    expect(r.capped).toBe(true);
  });
  it("Hard Faded + Gentle 1 → B (상한)", () => expect(gradeRule(d("Gentle"), [], "Hard Faded").value).toBe("B"));
  it("Hard Faded + Moderate 2 → B (원래 B, 상한 아님)", () => {
    const r = gradeRule(d("Moderate", 2), [], "Hard Faded");
    expect(r.value).toBe("B");
    expect(r.capped).toBe(false);
  });
  it("Hard Faded + Fair 1 → C", () => expect(gradeRule(d("Fair"), [], "Hard Faded").value).toBe("C"));
  it("Faded는 등급에 영향 없음 → S", () => expect(gradeRule([], [], "Faded").value).toBe("S"));
  it("Light Faded는 등급에 영향 없음 → A", () => expect(gradeRule(d("Gentle"), [], "Light Faded").value).toBe("A"));
});

describe("gradeRule: 미확인 부위 → 범위", () => {
  it("A + 미확인 → [A, B]", () => expect(gradeRule(d("Gentle"), ["겨드랑이"]).range).toEqual(["A", "B"]));
  it("B + 미확인 → [B, C]", () => expect(gradeRule(d("Moderate"), ["겨드랑이"]).range).toEqual(["B", "C"]));
  it("C + 미확인 → [C] (더 내려갈 곳 없음)", () => expect(gradeRule(d("Fair"), ["밑단"]).range).toEqual(["C"]));
  it("미확인 없음 → 한 개", () => expect(gradeRule(d("Moderate")).range).toEqual(["B"]));
});

describe("gradeRule: 정답 데이터 사례", () => {
  it("러셀 6번: 지퍼헤드 분실(Fair) → C", () =>
    expect(gradeRule([{ photo: 4, area: "지퍼·단추", kind: "기타", severity: "Fair" }]).value).toBe("C"));
  it("러셀 9번: 핀홀 + 이염 (Moderate 2) → B", () =>
    expect(gradeRule([
      { photo: 2, area: "원단 전체", kind: "핀홀·담배빵", severity: "Moderate" },
      { photo: 5, area: "원단 전체", kind: "얼룩", severity: "Moderate" },
    ]).value).toBe("B"));
  it("B11 4번: 무릎 국소 바램 + 허벅지 오염 + Hard Faded → B", () =>
    expect(gradeRule([
      { photo: 6, area: "원단 전체", kind: "색 바램", severity: "Moderate" },
      { photo: 6, area: "원단 전체", kind: "얼룩", severity: "Moderate" },
    ], [], "Hard Faded").value).toBe("B"));
  it("501 1번: 무릎 찢어짐(Fair) → C", () =>
    expect(gradeRule([{ photo: 3, area: "원단 전체", kind: "찢어짐", severity: "Fair" }]).value).toBe("C"));
});
