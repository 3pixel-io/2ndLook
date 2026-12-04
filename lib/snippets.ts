// 자주 쓰는 문구 (12-04) — AI 판매글에 한 번에 넣는 판매자 문구. 이 브라우저(localStorage)에만 저장한다
const KEY = "2ndlook.snippets.v1";
const MAX = 20;
export const SNIPPET_MAX_LEN = 200;

/** 처음 쓰는 사람에게 보여줄 예시 문구 (지우거나 바꿀 수 있음) */
export const DEFAULT_SNIPPETS = [
  "택배비 포함 가격입니다",
  "직거래 가능합니다",
  "실측 사이즈는 단면 기준입니다",
  "빈티지 특성상 교환·환불은 어렵습니다",
];

export function listSnippets(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [...DEFAULT_SNIPPETS];
  } catch { return [...DEFAULT_SNIPPETS]; }
}

function write(list: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 저장 못 해도 이번 화면에서는 쓸 수 있다 */ }
}

/** 문구 추가 (앞뒤 공백 정리, 같은 문구는 하나만, 최근 것이 앞) */
export function addSnippet(list: string[], text: string): string[] {
  const t = text.trim().slice(0, SNIPPET_MAX_LEN);
  if (!t) return list;
  const next = [t, ...list.filter((x) => x !== t)].slice(0, MAX);
  write(next);
  return next;
}

export function removeSnippet(list: string[], text: string): string[] {
  const next = list.filter((x) => x !== text);
  write(next);
  return next;
}

/** 글 칸의 커서 위치에 문구를 넣는다. 커서를 모르면 맨 끝에 새 줄로 붙인다 */
export function insertAt(draft: string, text: string, pos?: number | null): { value: string; cursor: number } {
  if (pos == null || pos < 0 || pos > draft.length) pos = draft.length;
  const before = draft.slice(0, pos);
  const after = draft.slice(pos);
  const lead = before && !before.endsWith("\n") ? "\n" : "";
  const trail = after && !after.startsWith("\n") ? "\n" : "";
  const value = before + lead + text + trail + after;
  return { value, cursor: (before + lead + text).length };
}
