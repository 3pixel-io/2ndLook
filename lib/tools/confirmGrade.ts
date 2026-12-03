// 체크리스트로 등급 확정 — 사진으로 확인 못 한 부위를 판매자가 직접 체크하면 범위(B~C)를 한 등급으로 바꾼다
// - 등급은 여전히 gradeRule이 정한다: 체크 답을 하자로 바꿔 넣고, 답한 부위는 미확인에서 뺀다
// - 판매글에는 일반 하자 문구로만 들어간다 (12-03: "판매자 직접 확인" 표시는 빼기로 결정)
import { gradeRule } from "./gradeRule";
import { priceCalc, type PriceInput } from "./priceCalc";
import { disclosureText, negotiationPoints } from "./texts";
import type { Defect, FadeTag, Severity } from "../types";

export type CheckAnswer = "ok" | Severity; // ok = 깨끗해요
export const CHECK_LABEL: Record<CheckAnswer, string> = {
  ok: "깨끗해요", Gentle: "사용감 조금", Moderate: "눈에 띄는 하자", Fair: "구멍·찢어짐·수선",
};

/** 미확인 문구(자유 텍스트) → 하자 부위 이름 */
const AREA_HINTS: [RegExp, string][] = [
  [/목|카라|넥/, "목·카라"], [/소매|커프/, "소매 끝"], [/밑단|헴/, "밑단"], [/겨드랑/, "겨드랑이"],
  [/지퍼|단추|버튼|스냅/, "지퍼·단추"], [/주머니|포켓/, "주머니"], [/허리|벨트/, "허리·벨트고리"], [/가랑이|크로치/, "가랑이"],
  [/안감|원단|전체/, "원단 전체"],
];
export const areaOf = (part: string) => AREA_HINTS.find(([re]) => re.test(part))?.[1] ?? "기타";

export interface ConfirmInput {
  defects: Defect[];            // AI가 사진에서 찾은 하자 (체크 전 원본)
  unverified: string[];         // 체크 전 미확인 부위
  fadeTag: FadeTag | null;
  answers: Record<string, CheckAnswer>; // 미확인 부위 → 답
  priceInput: PriceInput;       // 검수 때 쓴 가격 입력
  webMedian?: number | null;    // 나중에 도착한 웹 시세 (실거래 기준일 때 교차 확인용)
}

export function confirmGrade(q: ConfirmInput) {
  const answered = q.unverified.filter((u) => q.answers[u]);
  const remaining = q.unverified.filter((u) => !q.answers[u]);
  const added: Defect[] = answered
    .filter((u) => q.answers[u] !== "ok")
    .map((u) => {
      const sev = q.answers[u] as Severity;
      return { photo: 0, area: areaOf(u), kind: "기타", severity: sev, note: `${u} ${CHECK_LABEL[sev]} 존재` };
    });
  const clean = answered.filter((u) => q.answers[u] === "ok");
  const defects = [...q.defects, ...added];

  const grade = gradeRule(defects, remaining, q.fadeTag);
  const webMedian = q.priceInput.baseSource === "real" ? q.webMedian ?? q.priceInput.webMedian ?? null : q.priceInput.webMedian ?? null;
  const priceInput: PriceInput = { ...q.priceInput, gradeRange: grade.range, unverified: remaining, webMedian };
  const price = priceCalc(priceInput);

  let disclosure = disclosureText(grade.value, defects, q.fadeTag, remaining);
  if (clean.length) disclosure += `\n${clean.join(", ")} 하자 없음`;

  const warnings = [...price.warnings];
  if (answered.length) warnings.push(`사진이 아니라 판매자 체크로 확정한 부위: ${answered.join(", ")}`);

  return {
    grade, price, defects, unverified: remaining, priceInput, warnings,
    texts: { disclosure, negotiation: negotiationPoints(defects) },
  };
}
