// 하자 고지 문구·협상 포인트 — 모델 없이 코드로 만든다 (빠르고, 문구에 없는 하자가 생기지 않음)
// 형식은 판매글 그대로 "• Condition - n/10" + 두 줄. 하자 하나하나는 리포트 하자 목록에서 보이므로 여기선 요약만
import type { Defect, FadeTag, Grade } from "../types";

/** 등급 → 판매글 컨디션 점수 (판매글 관례) */
const CONDITION_SCORE: Record<Grade, string> = { S: "9/10", A: "8/10", B: "8/10", C: "7/10" };

// 셋째 줄에 넣을 핵심 특징 (심한 것부터). 해짐·보풀·사용감은 둘째 줄 "사용감"으로 충분해서 뺀다
const TAGS: { tag: string; test: (text: string) => boolean }[] = [
  { tag: "디스", test: (t) => /찢어|구멍|핀홀|담배|디스/.test(t) },
  { tag: "리페어", test: (t) => /리페어|수선|다닝|덧댐|패치/.test(t) },
  { tag: "얼룩", test: (t) => /얼룩|오염|변색/.test(t) },
  { tag: "부속 결손", test: (t) => /결손/.test(t) },
];

/** 하자 목록 → 핵심 특징 ["디스", "리페어"] */
export function defectTags(defects: Defect[]): string[] {
  return TAGS.filter(({ test }) => defects.some((d) => test(`${d.kind ?? ""} ${d.note ?? ""}`))).map((x) => x.tag);
}

const FADE_PREFIX: Partial<Record<FadeTag, string>> = { "Faded": "페이딩 잘 빠진", "Hard Faded": "하드 페이딩" };

/** 판매글 하자 고지 (12-04: 정보량 최소로, 세 줄 안쪽)
 *  • Condition - 8/10
 *  빈티지 특성상 페이딩 및 사용감 존재
 *  디스 개체 */
export function disclosureText(grade: Grade, defects: Defect[], fade: FadeTag | null, unverified: string[] = [], _clean: string[] = []): string {
  const lines = [`• Condition - ${fade === "Hard Faded" ? "Hard Faded" : CONDITION_SCORE[grade]}`];
  lines.push(fade ? "빈티지 특성상 페이딩 및 사용감 존재" : defects.length ? "빈티지 특성상 사용감 존재" : "사용감 거의 없는 컨디션");
  const tags = defectTags(defects);
  const prefix = fade ? FADE_PREFIX[fade] : undefined;
  if (tags.length || prefix) lines.push(`${[prefix, tags.join("·")].filter(Boolean).join(" ")} 개체`);
  if (unverified.length) lines.push(`${unverified.join(", ")} 사진 확인 부탁드립니다`);
  return lines.join("\n");
}

/** 판매글 소개 (12-04): 택 정보 한 줄 + 매력 2~3줄, 문단 띄워서
 *  Made in USA, 97년 10월
 *
 *  무릎 디스가 매력적인 개체입니다
 *  정석적인 스트레이트핏이 일품인 501입니다 */
/** 판매글·카드에 적을 만한 생산국만 (12-04): 가치가 있는 생산국(USA, Japan 등)만 쓰고 China·Vietnam 같은 일반 생산국은 뺀다 */
const NOTABLE_ORIGIN = /\b(usa|u\.s\.a|united states|america|japan|canada|england|scotland|great britain|united kingdom|uk|italy|france|germany|belgium|switzerland|mexico|korea)\b|미국|일본|캐나다|영국|이탈리아|프랑스|독일|멕시코|한국|대한민국/i; // 12-04: 멕시코·한국까지 표기
export function notableOrigin(madeIn: string | undefined): string {
  const where = (madeIn ?? "").trim();
  if (!where || !NOTABLE_ORIGIN.test(where)) return "";
  return /^made\s+in/i.test(where) ? where.replace(/^made\s+in/i, "Made in") : `Made in ${where}`;
}

/** 판매글에서 년도 표기를 지운다 (12-04 판매자 요청: 년도는 자동으로 넣지 않음)
 *  1997 / 2023년 / 2023년식 / 90s / 90년대 / 97년 / '97 같은 표기만 지우고 501·70646 같은 모델 번호는 그대로 둔다 */
export function stripYears(text: string): string {
  return text.split("\n").map((line) => {
    if (!line.trim()) return line;
    const out = line
      .replace(/(?<![\dA-Za-z])(19|20)\d{2}\s*(년식|년도|년대|년|s)?(?![\dA-Za-z])/g, "")
      .replace(/(?<![\dA-Za-z])\d0\s*(s|년대)(?![A-Za-z])/g, "")
      .replace(/(?<!\d)\d{2}\s*(년식|년도|년)(?=\s|$|[,.·의에])/g, "")
      .replace(/(?<![\w])['’]\d{2}(?!\d)/g, "")
      .replace(/\(\s*\)/g, "").replace(/\s*,\s*(,|$)/g, "$1").replace(/^[\s,·]+/, "").replace(/\s{2,}/g, " ").trimEnd();
    return out;
  }).filter((line, i, arr) => line.trim() || (i > 0 && arr[i - 1].trim())).join("\n").trim();
}

export function introText(item: { madeIn?: string; madeDate?: string }, highlights: string[] = []): string {
  const made = notableOrigin(item.madeIn);
  // 12-04 판매자 요청: 년도(madeDate)는 판매글에 자동으로 넣지 않는다 (필요하면 판매자가 직접 쓴다). 생산국만
  const tag = made;
  const lines = highlights.map((h) => stripYears(h.trim().replace(/^[-•·]\s*/, ""))).filter((h) => h.length >= 4).slice(0, 3);
  return [tag, lines.join("\n")].filter(Boolean).join("\n\n");
}

export function negotiationPoints(defects: Defect[]): string[] {
  return defects
    .filter((d) => d.severity !== "Gentle")
    .map((d) => d.note?.trim() || `${d.area} ${d.kind}`);
}
