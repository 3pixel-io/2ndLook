// 등급 규칙 도구 — 모델이 아니라 이 함수가 등급을 정한다 (PRD 7.1)
import type { Defect, FadeTag, Grade, GradeResult } from "../types";

const ORDER: Grade[] = ["S", "A", "B", "C"];
const lower = (g: Grade): Grade => ORDER[Math.min(ORDER.indexOf(g) + 1, ORDER.length - 1)];

export function gradeRule(
  defects: Defect[],
  unverified: string[] = [],
  fadeTag: FadeTag | null = null,
): GradeResult {
  const g = defects.filter((d) => d.severity === "Gentle").length;
  const m = defects.filter((d) => d.severity === "Moderate").length;
  const f = defects.filter((d) => d.severity === "Fair").length;

  let value: Grade =
    f >= 1 || m >= 4 ? "C" :
    m >= 1 || g >= 3 ? "B" :
    g >= 1 ? "A" : "S";

  // Hard Faded는 최고 B (Fair 하자나 Moderate 4개 이상이면 위에서 이미 C)
  let capped = false;
  if (fadeTag === "Hard Faded" && (value === "S" || value === "A")) {
    value = "B";
    capped = true;
  }

  // 미확인 부위가 있으면 한 단계 아래까지 범위로 (C는 더 내려갈 곳이 없음)
  const range: Grade[] = unverified.length > 0 && value !== "C" ? [value, lower(value)] : [value];

  return { value, range, capped, reason: reasonOf(value, g, m, f, capped, fadeTag) };
}

function reasonOf(value: Grade, g: number, m: number, f: number, capped: boolean, fade: FadeTag | null): string {
  if (capped) return "옷 전체 강한 페이딩 (Hard Faded, 최고 B)";
  if (f >= 1) return `중대한 하자(Fair) ${f}개`;
  if (m >= 4) return `중간 하자(Moderate) ${m}개`;
  if (m >= 1) return `중간 하자(Moderate) ${m}개` + (g ? `, 가벼운 하자 ${g}개` : "");
  if (g >= 3) return `가벼운 하자(Gentle) ${g}개`;
  if (g >= 1) return `가벼운 사용감 ${g}개`;
  return fade ? `하자 없음 · ${fade}` : "하자 없음";
}
