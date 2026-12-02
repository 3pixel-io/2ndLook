import { describe, it, expect } from "vitest";
import { disclosureText, negotiationPoints } from "../lib/tools/texts";
import type { Defect } from "../lib/types";

const defects: Defect[] = [
  { photo: 4, area: "소매 끝", kind: "해짐", severity: "Moderate", note: "오른쪽 소매 끝 약 1cm 올 풀림" },
  { photo: 2, area: "원단 전체", kind: "보풀", severity: "Gentle", note: "앞판 가벼운 보풀" },
  { photo: 3, area: "원단 전체", kind: "찢어짐", severity: "Fair", note: "왼쪽 무릎 약 3cm 찢어짐" },
];

describe("하자 고지 문구", () => {
  const t = disclosureText("C", defects, "Faded", ["겨드랑이"]);
  it("판매글 형식 첫 줄", () => expect(t.split("\n")[0]).toBe("• Condition - 7/10"));
  it("심한 하자부터", () => expect(t.indexOf("무릎")).toBeLessThan(t.indexOf("소매")));
  it("미확인 부위 안내", () => expect(t).toContain("겨드랑이 부위는 사진으로 확인 부탁드립니다"));
  it("Hard Faded는 컨디션 줄에 표시", () => expect(disclosureText("B", [], "Hard Faded").split("\n")[0]).toBe("• Condition - Hard Faded"));
  it("협상 포인트는 Gentle 제외", () => expect(negotiationPoints(defects)).toHaveLength(2));
});
