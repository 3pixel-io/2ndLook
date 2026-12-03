import { describe, it, expect } from "vitest";
import { frontPhotoOf } from "../lib/tools/frontPhoto";

describe("frontPhotoOf: 카드에 쓸 정면 사진", () => {
  it("'앞' 칸 사진이 가장 우선 (AI가 다른 사진을 골라도)", () => {
    expect(frontPhotoOf([{ slot: "뒤" }, { slot: "가랑이" }, { slot: "앞" }], 1)).toBe(3);
  });
  it("신발은 '옆' 칸", () => {
    expect(frontPhotoOf([{ slot: "밑창" }, { slot: "옆" }], 1)).toBe(2);
  });
  it("칸 없이 올렸으면 AI 선택", () => {
    expect(frontPhotoOf([{}, {}, {}], 2)).toBe(2);
  });
  it("AI가 뒷면·디테일 칸을 고르면 버리고 디테일 칸이 아닌 첫 사진", () => {
    expect(frontPhotoOf([{ slot: "뒤" }, { slot: "밑단" }, {}], 1)).toBe(3);
  });
  it("AI 선택이 없으면 디테일 칸이 아닌 첫 사진, 그것도 없으면 1번", () => {
    expect(frontPhotoOf([{ slot: "뒤" }, {}], null)).toBe(2);
    expect(frontPhotoOf([{ slot: "뒤" }, { slot: "밑단" }], null)).toBe(1);
  });
  it("칸 없이 올렸을 때 AI가 택 사진을 골라도 '전체앞' 사진을 쓴다", () => {
    expect(frontPhotoOf([{}, {}, {}], 1, ["택", "부분", "전체앞"])).toBe(3);
  });
  it("전체앞이 없으면 전체뒤라도 부분·택보다 우선", () => {
    expect(frontPhotoOf([{}, {}, {}], 1, ["택", "부분", "전체뒤"])).toBe(3);
  });
  it("종류 개수가 사진 수와 다르면 종류는 무시", () => {
    expect(frontPhotoOf([{}, {}], 2, ["택"])).toBe(2);
  });
});
