// 하자 고지 문구·협상 포인트 — 모델 없이 코드로 만든다 (빠르고, 문구에 없는 하자가 생기지 않음)
// 형식은 3pixel 판매글 그대로: "• Condition - n/10"
import type { Defect, FadeTag, Grade } from "../types";

/** 등급 → 판매글 컨디션 점수 (판매글 관례, 필요하면 config로 옮겨 조정) */
const CONDITION_SCORE: Record<Grade, string> = { S: "9/10", A: "8/10", B: "8/10", C: "7/10" };

const FADE_LINE: Record<FadeTag, string> = {
  "Light Faded": "빈티지 특성상 약간의 페이딩 존재",
  "Faded": "페이딩 잘 빠진 개체",
  "Hard Faded": "하드 페이딩 개체",
};

export function disclosureText(grade: Grade, defects: Defect[], fade: FadeTag | null, unverified: string[] = []): string {
  const lines = [`• Condition - ${fade === "Hard Faded" ? "Hard Faded" : CONDITION_SCORE[grade]}`];
  lines.push(defects.length || fade ? "빈티지 특성상 사용감 존재" : "사용감 거의 없는 컨디션");
  if (fade && fade !== "Hard Faded") lines.push(FADE_LINE[fade]);
  if (fade === "Hard Faded") lines.push(FADE_LINE["Hard Faded"]);
  // 심한 것부터
  const order = { Fair: 0, Moderate: 1, Gentle: 2 } as const;
  [...defects].sort((a, b) => order[a.severity] - order[b.severity]).forEach((d) => {
    const body = d.note?.trim() || `${d.area} ${d.kind}`;
    lines.push(body.endsWith("존재") || body.endsWith("있습니다") ? body : `${body} 존재`);
  });
  if (unverified.length) lines.push(`${unverified.join(", ")} 부위는 사진으로 확인 부탁드립니다`);
  return lines.join("\n");
}

export function negotiationPoints(defects: Defect[]): string[] {
  return defects
    .filter((d) => d.severity !== "Gentle")
    .map((d) => d.note?.trim() || `${d.area} ${d.kind}`);
}
