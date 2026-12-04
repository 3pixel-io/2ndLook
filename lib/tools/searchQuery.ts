// 웹 시세 검색어 다듬기
/** 상품명에서 홍보 문구·기호를 빼고 검색어로 (예: "[급처] 리바이스 501 정품!!" → "리바이스 501") */
export function cleanName(name: string): string {
  return name
    .replace(/\[[^\]]*\]|\([^)]*급처[^)]*\)/g, " ")
    .replace(/급처|정품|희귀|레어|무료\s*배송|택포|새\s*상품급?|최저가|가격\s*내림|네고\s*(가능|불가)?|특가|[SA]급|빈티지\s*감성|소장용/gi, " ")
    .replace(/[!~★☆♥*#@/|]+/g, " ")
    .replace(/\s+/g, " ").trim();
}

/** 연대를 언어별 검색어에 붙인다 (12-04): 택으로 90s가 나왔으면 한국어·영어 "90s" / 일본어 "90年代"로 찾아야 같은 시대 판매글과 가격이 맞는다
 *  이미 연대가 들어 있으면 그대로 */
export function withEra(q: { ko: string; en: string; ja: string }, era: string | undefined, year?: string) {
  const m = (era ?? "").match(/^(\d)0s$/);
  if (!m) return q;
  // 1999년 이후 옷은 붙이지 않는다 (00s·10s·20s, 또는 택 연도 1999 이상): 현행·근래 옷은 연대 표기 없이 팔리는 경우가 대부분
  if (Number(m[1]) < 5) return q; // 00s·10s·20s
  if (year && Number(year) >= 1999) return q;
  const d = `${m[1]}0`;
  const add = (text: string, tag: string) => (new RegExp(`(?<!\\d)${d}(s|'s|\\s*년대|年代)`, "i").test(text) ? text : `${text} ${tag}`);
  return { ko: add(q.ko, `${d}s`), en: add(q.en, `${d}s`), ja: add(q.ja, `${d}年代`) }; // 한국 판매글도 "90s" 표기가 많아서 그대로
}

const normT = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[\s'’\-_.·]/g, "");

/** 판매글 상품명이 이 옷과 관련 있는지 (12-04): 다른 모델(505 ↔ 501)·다른 브랜드가 섞이는 걸 막는다
 *  - 모델 번호(숫자가 든 3글자 이상: 501, B11, ML-P01)가 있으면 상품명에 그 번호가 있어야 한다
 *  - 모델 번호가 없으면 브랜드(한·영·일 중 하나)가 있어야 한다
 *  - 상품명을 못 읽었으면 판단하지 않고 남긴다 */
export function keyTokens(line: string): string[] {
  return line.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, "")).filter((w) => /\d/.test(w) && w.replace(/-/g, "").length >= 3 && !/^(19|20)\d\ds?$|^\d0s$/.test(w)).map(normT);
}
export function relevantTitle(title: string | null | undefined, keys: string[], brands: string[]): boolean {
  if (!title?.trim()) return true;
  const t = normT(title);
  if (keys.length) return keys.some((k) => t.includes(k));
  const bs = brands.map(normT).filter((b) => b.length >= 2);
  return !bs.length || bs.some((b) => t.includes(b));
}

/** 검색어 넓히기 (12-04): 첫 검색이 0건이면 모델 코드·색을 빼고 다시 찾는다
 *  "Homme Plisse Issey Miyake ML-P01 black" → "Homme Plisse Issey Miyake"
 *  - 글자와 숫자가 섞인 코드(ML-P01, HP33JF214)는 뺀다. 숫자만 있는 모델 번호(501, 517)는 남긴다
 *  - 색 이름(영어·한글·일본어)은 뺀다 */
const COLORS = /^(black|white|navy|blue|indigo|gray|grey|charcoal|beige|ivory|cream|brown|khaki|olive|green|red|burgundy|pink|purple|yellow|orange|denim|블랙|화이트|네이비|블루|그레이|회색|베이지|아이보리|브라운|카키|올리브|그린|레드|버건디|핑크|퍼플|옐로우|오렌지|검정|흰색|남색|청|ブラック|ホワイト|ネイビー|ブルー|グレー|ベージュ|ブラウン|カーキ|グリーン|レッド|黒|白|紺)$/i;
export function broadenQuery(text: string): string {
  return text.split(/\s+/)
    .filter((w) => w && !(/\d/.test(w) && /[A-Za-z-]/.test(w)) && !COLORS.test(w))
    .join(" ").trim();
}

/** 한국어 짧은 검색어 (12-04): 국내 판매글 제목은 "슈프림 핀업 치노"처럼 짧게 쓰는 경우가 많아서, 품목명을 빼고 다시 찾는다
 *  "슈프림 핀업 치노 팬츠" → "슈프림 핀업 치노", "리바이스 501 청바지" → "리바이스 501" */
const KO_ITEM = /^(팬츠|바지|청바지|데님|진|슬랙스|치노팬츠|카고팬츠|반바지|쇼츠|후드티|후드|후드집업|집업|맨투맨|스웨트셔츠|티셔츠|반팔|긴팔|셔츠|자켓|재킷|점퍼|코트|패딩|베스트|조끼|니트|스웨터|가디건|트러커|블루종|스니커즈|신발|운동화|가방|백팩|토트백|모자|캡)$/;
export function shortKo(q: string): string {
  const words = q.trim().split(/\s+/);
  const kept = words.filter((w) => !KO_ITEM.test(w));
  if (kept.length && kept.length < words.length) return kept.join(" ");
  return words.length > 2 ? words.slice(0, -1).join(" ") : q.trim(); // 품목명이 없으면 마지막 단어를 뺀다
}
