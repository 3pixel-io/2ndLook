import { describe, it, expect } from "vitest";
import { disclosureText, negotiationPoints, defectTags, introText } from "../lib/tools/texts";
import type { Defect } from "../lib/types";

const d = (note: string, kind: string, severity: Defect["severity"] = "Fair", area = "원단 전체"): Defect => ({ photo: 1, area, kind, severity, note });

// 12-04 실제 리바이스 검수 결과 (예전엔 9줄로 나열)
const jeans: Defect[] = [
  d("오른쪽 뒷주머니 약 8cm 찢어짐", "찢어짐", "Fair", "주머니"),
  d("오른쪽 무릎 다닝 수선", "리페어"),
  d("밑단 안쪽 구멍·찢어짐·수선", "찢어짐", "Fair", "밑단"),
  d("가랑이 사용감 조금", "해짐", "Gentle", "가랑이"),
];

describe("하자 고지 문구 (세 줄 요약)", () => {
  it("판매글 형식 그대로 짧게", () => {
    expect(disclosureText("B", [d("왼쪽 무릎 약 3cm 찢어짐", "찢어짐")], "Light Faded")).toBe(
      ["• Condition - 8/10", "빈티지 특성상 페이딩 및 사용감 존재", "디스 개체"].join("\n"));
  });
  it("여러 하자는 특징만 묶는다", () => {
    expect(disclosureText("C", jeans, "Faded")).toBe(
      ["• Condition - 7/10", "빈티지 특성상 페이딩 및 사용감 존재", "페이딩 잘 빠진 디스·리페어 개체"].join("\n"));
  });
  it("자잘한 사용감만 있으면 두 줄", () => {
    expect(disclosureText("A", [d("앞판 가벼운 보풀", "보풀", "Gentle")], null)).toBe("• Condition - 8/10\n빈티지 특성상 사용감 존재");
  });
  it("Hard Faded는 컨디션 줄에 표시", () => expect(disclosureText("B", [], "Hard Faded").split("\n")).toEqual(["• Condition - Hard Faded", "빈티지 특성상 페이딩 및 사용감 존재", "하드 페이딩 개체"]));
  it("미확인 부위 안내", () => expect(disclosureText("B", [], null, ["겨드랑이"])).toContain("겨드랑이 사진 확인 부탁드립니다"));
  it("특징 태그", () => expect(defectTags(jeans)).toEqual(["디스", "리페어"]));
  it("협상 포인트는 Gentle 제외", () => expect(negotiationPoints(jeans)).toHaveLength(3));
});

describe("판매글 소개 (택 정보 + 매력)", () => {
  it("택 정보 한 줄, 문단 띄우고 매력", () => {
    expect(introText({ madeIn: "USA", madeDate: "97년 10월" }, ["무릎 디스가 매력적인 개체입니다", "- 정석 스트레이트핏 501입니다"])).toBe(
      "Made in USA\n\n무릎 디스가 매력적인 개체입니다\n정석 스트레이트핏 501입니다");
  });
  it("택 정보가 없으면 매력만, 둘 다 없으면 빈 문자열", () => {
    expect(introText({}, ["핏이 좋은 개체입니다"])).toBe("핏이 좋은 개체입니다");
    expect(introText({ madeIn: "made in Japan" })).toBe("Made in Japan");
    expect(introText({ madeIn: "China", madeDate: "2016" }, ["핏이 좋은 개체입니다"])).toBe("핏이 좋은 개체입니다"); // 일반 생산국은 빼고, 년도는 넣지 않는다
    expect(introText({ madeIn: "Made in Vietnam" })).toBe("");
    expect(introText({ madeIn: "Mexico" })).toBe("Made in Mexico");
    expect(introText({ madeIn: "Korea" })).toBe("Made in Korea");
    expect(introText({}, [])).toBe("");
  });
});

describe("판매글 년도 지우기 (stripYears)", () => {
  it("년도 표기만 지우고 모델 번호는 남긴다", async () => {
    const { stripYears } = await import("../lib/tools/texts");
    expect(stripYears("Made in Japan, 2007")).toBe("Made in Japan");
    expect(stripYears("2023년 일본 생산의 탄탄한 개체입니다")).toBe("일본 생산의 탄탄한 개체입니다");
    expect(stripYears("90년대 감성의 LVC 70646입니다")).toBe("감성의 LVC 70646입니다");
    expect(stripYears("정석 501입니다")).toBe("정석 501입니다");
    expect(stripYears("2023")).toBe("");
  });
});
