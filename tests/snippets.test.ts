import { describe, expect, it } from "vitest";
import { addSnippet, insertAt, removeSnippet } from "../lib/snippets";

describe("자주 쓰는 문구", () => {
  it("맨 끝에 새 줄로 붙인다", () => {
    expect(insertAt("가\n나", "택포").value).toBe("가\n나\n택포");
  });
  it("커서 위치(줄 중간)에 넣으면 앞뒤로 줄을 나눈다", () => {
    const r = insertAt("가나", "택포", 1);
    expect(r.value).toBe("가\n택포\n나");
    expect(r.cursor).toBe(4);
  });
  it("빈 글에는 문구만", () => {
    expect(insertAt("", "택포").value).toBe("택포");
  });
  it("같은 문구는 하나만, 최근 것이 앞", () => {
    expect(addSnippet(["a", "b"], " b ")).toEqual(["b", "a"]);
    expect(addSnippet(["a"], "  ")).toEqual(["a"]);
  });
  it("삭제", () => {
    expect(removeSnippet(["a", "b"], "a")).toEqual(["b"]);
  });
});
