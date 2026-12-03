import { describe, it, expect } from "vitest";
import { cleanName } from "../lib/tools/searchQuery";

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
