// 가격 계산 도구 — 등급 배수, 추천가, 최대 매입가, 도착가, 신뢰도 (PRD 7.2, 7.3)
import {
  BUY_GAUGE_DISCOUNT, CATEGORY_MARGIN, CONFIDENCE, CUSTOMS, DEFAULT_MARGIN, GRADE_MULTIPLIER, SHIPPING_COST, WEB_SELL, priceGroupOf,
} from "../config";
import type { Confidence, ConfidenceScore, Grade } from "../types";

const round1000 = (x: number) => Math.round(x / 1000) * 1000;
/** 웹 기준 반올림 (12-04): 조회마다 판매글이 조금씩 바뀌어 생기는 흔들림을 숨긴다. 10만원 이하 5천원, 그 위는 1만원 단위 */
export const roundWeb = (x: number) => { const step = x <= 100000 ? 5000 : 10000; return Math.round(x / step) * step; };
const floor1000 = (x: number) => Math.floor(x / 1000) * 1000;
const won = (x: number) => `${Math.round(x).toLocaleString("ko-KR")}원`;

export interface PriceInput {
  median: number | null;        // 기준 시세
  baseSource: "real" | "ask" | "web-sold" | "web-ask"; // real/ask = (구) 장부 기준, web-* = 12-03부터 웹 시세 기준
  web?: { count: number; sold: number; ask?: number; verified: boolean; p25: number; p75: number; rawMedian: number; trimmed?: number; few?: number; oneSource?: boolean; domesticOnly?: boolean; foreignDropped?: number; foreign?: number; foreignFactor?: number; foreignCalibrated?: boolean; ledger?: Ledger }; // 웹 기준일 때 근거
  realCount: number;            // 실거래 표본 수
  gradeRange: Grade[];          // gradeRule().range
  category: string | null;
  webMedian?: number | null;    // 웹 시세 (실거래와 비교용)
  lotMissed?: boolean;          // 같은 LOT 거래 없이 기본 모델로 계산했는지
  level?: "lot" | "line" | "brand" | "none"; // 실거래를 어느 수준에서 찾았는지 (brand면 같은 모델이 아님)
  unverified?: string[];        // 미확인 부위 (게이지 안내 문구용)
  ledger?: Ledger | null;       // 12-04 D안: 같은 모델 내 실거래 (3건 이상이면 웹 시세와 반반)
}
export interface Ledger { count: number; median: number; level: "lot" | "line" }

export interface PriceOutput {
  sell: { value: number; low: number; high: number; formula: string; rangeOnly?: boolean } | null;
  buy: { max: number; formula: string; base: "web"; conservative: number } | null; // 살 때 매입가: 웹 시세 기준만 (없으면 null)
  confidence: Confidence;       // 게이지 점수에서 나온 3단계 (5·4 높음 / 3 보통 / 2·1 낮음)
  score: ConfidenceScore;       // 5칸 게이지
  multiplier: number;
  warnings: string[];
}

/** 5칸 게이지 점수 (12-03 확정) */
export function confidenceScore(p: Pick<PriceInput, "baseSource" | "realCount" | "gradeRange" | "median" | "webMedian" | "level" | "lotMissed" | "unverified" | "web">): ConfidenceScore {
  const reasons: string[] = [];
  let hint: string | null = null;
  if (p.baseSource === "web-sold" || p.baseSource === "web-ask") return webScore(p);
  const real = p.baseSource === "real" && p.median != null && p.realCount > 0;
  const level = p.level ?? (real ? "line" : "none");

  // ① 근거가 얼마나 같은 옷인가: 같은 LOT 2 / 같은 기본 모델 1 / 브랜드 평균·웹만 0
  let match = 0;
  if (real && level === "lot") match = 2;
  else if (real && level === "line") { match = 1; if (p.lotMissed) reasons.push("같은 LOT 거래가 없어 기본 모델로 계산했어요"); }
  else if (real && level === "brand") reasons.push("같은 모델 거래가 없어 브랜드 평균이에요");
  else reasons.push("실제 판매 기록이 없어 호가 기준이에요");

  // ② 실거래가 충분한가 (같은 모델일 때만): 5건+ 1 / 2~4건 0.5 / 0~1건 0
  let count = 0;
  if (match > 0) {
    count = p.realCount >= CONFIDENCE.HIGH_MIN_REAL ? 1 : p.realCount >= 2 ? 0.5 : 0;
    if (count < 1) reasons.push(`실거래 ${p.realCount}건${p.realCount < 2 ? "뿐" : ""}이에요`);
  }

  // ③ 등급이 확정됐나
  const graded = p.gradeRange.length === 1 ? 1 : 0;
  if (!graded) {
    reasons.push("미확인 부위가 있어 등급이 범위예요");
    if (p.unverified?.length) hint = `${p.unverified.slice(0, 2).join(", ")} 부위를 사진이나 체크리스트로 확인하면 한 칸 올라가요`;
  }

  // ④ 웹 시세와 맞나: 차이 30% 미만 또는 웹 없음 1 / 30% 이상 0
  let webAgree = 1;
  if (real && p.webMedian && Math.abs(p.webMedian - p.median!) / p.median! >= CONFIDENCE.WEB_DIFF_LOW) {
    webAgree = 0; reasons.push("웹 호가와 30% 넘게 차이 나요");
  }

  const total = match + count + graded + webAgree;
  const score = Math.max(1, Math.min(5, Math.floor(total))) as ConfidenceScore["score"]; // 0.5는 내림
  return { score, parts: { match, count, graded, webAgree }, reasons, hint };
}

/** 웹 시세 기준 게이지 (12-03): ①판매완료 기준 2 / 출처 확인된 호가 5건+ 1 / 그 외 0  ②웹 5건+ 1, 3~4건 0.5  ③등급 확정 1  ④출처 확인 1 */
function webScore(p: Pick<PriceInput, "baseSource" | "gradeRange" | "unverified" | "web">): ConfidenceScore {
  const reasons: string[] = [];
  let hint: string | null = null;
  const w = p.web ?? { count: 0, sold: 0, verified: false, p25: 0, p75: 0, rawMedian: 0 };
  let match = 0;
  if (p.baseSource === "web-sold") match = 2;
  else if (w.verified && w.count >= WEB_SELL.ENOUGH) { match = 1; reasons.push(`판매완료가 ${w.sold}건뿐이라 판매 중 가격을 같이 썼어요`); }
  else reasons.push("판매 중 가격(호가)만으로 계산했어요");
  const count = w.count >= WEB_SELL.ENOUGH ? 1 : w.count >= 3 ? 0.5 : 0;
  if (count < 1) reasons.push(`웹 시세가 ${w.count}건뿐이에요`);
  const graded = p.gradeRange.length === 1 ? 1 : 0;
  if (!graded) {
    reasons.push("미확인 부위가 있어 등급이 범위예요");
    if (p.unverified?.length) hint = `${p.unverified.slice(0, 2).join(", ")} 부위를 사진이나 체크리스트로 확인하면 한 칸 올라가요`;
  }
  const webAgree = w.verified ? 1 : 0; // ④ 웹 기준일 때는 '구글 검색 출처가 확인됐나'
  if (!webAgree) reasons.push("검색 출처가 확인되지 않은 가격이 섞여 있어요");
  // C. 가격이 넓게 퍼져 있으면 한 칸 깎는다 (하위 25%와 상위 25%가 1.8배 이상 차이: 서로 다른 물건·상태가 섞였을 가능성)
  const wide = w.p25 > 0 && w.p75 / w.p25 >= WEB_SELL.WIDE_RATIO;
  // 12-04: 국내 판매글이 하나도 없으면(해외 가격만) 한 칸 감점 — 보정값이 가정이라
  const foreignOnly = w.count > 0 && (w.foreign ?? 0) === w.count;
  if (foreignOnly) reasons.push("국내 판매글 없이 해외 가격만으로 계산했어요");
  if (w.few) reasons.push(`국내 판매글 ${w.few}건으로 낸 참고가예요`);
  if (w.oneSource) reasons.push("판매글이 한 곳에서만 나왔어요");
  if (wide) reasons.push(`웹 가격 차이가 커요 (${won(w.p25)}~${won(w.p75)})`);
  const score = Math.max(1, Math.min(5, Math.floor(match + count + graded + webAgree - (wide ? 1 : 0) - (foreignOnly ? 1 : 0) - (w.few ? 2 : 0)))) as ConfidenceScore["score"];
  return { score, parts: { match, count, graded, webAgree }, reasons, hint };
}

/** 국내 중고 플랫폼인지 (12-04 B안: 국내 판매글이 충분하면 해외 가격은 계산에서 뺀다) */
// 12-04 판매자 결정: 적정가는 국내 중고 플랫폼(번개장터·후루츠패밀리·당근·헬로마켓) + 국내 중고·빈티지 쇼핑몰 기준. 크림(새상품 위주)은 국내로 치지 않는다
const DOMESTIC = /번개|bunjang|후루츠|fruits|당근|daangn|karrot|헬로마켓|hellomarket|중고나라|joonggonara|스마트스토어|smartstore|\.co\.kr|\.kr\b/i;
const NOT_DOMESTIC = /크림|kream|무신사|musinsa|솔드아웃|soldout|^웹$/i;
// 해외 플랫폼 (12-04: 해외 보정 대상). 이름을 모르는 플랫폼은 보정하지 않는다
const FOREIGN = /ebay|이베이|grailed|그레일드|depop|디팝|vinted|빈티드|poshmark|mercari|メルカリ|메르카리|ラクマ|라쿠마|rakuma|fril|ヤフオク|야후옥션|yahoo|2nd\s*street|セカンドストリート/i;
export const isForeign = (platform: string | undefined) => !!platform && FOREIGN.test(platform);
// 국내 플랫폼 이름이거나, 해외가 아닌 한글 이름(국내 빈티지 쇼핑몰 등)이면 국내로 본다
export const isDomestic = (platform: string | undefined) =>
  !!platform && !NOT_DOMESTIC.test(platform.trim()) && !isForeign(platform) && (DOMESTIC.test(platform) || /[가-힣]/.test(platform));

/** 웹 시세 → 팔 때 가격 입력 (12-04 보정)
 *  A. 판매완료와 판매 중을 한데 모은다: 판매 중 가격만 × 호가 보정(0.9) 후 같이 중앙값 (예전엔 판매완료 3건이 되면 판매 중을 통째로 버려 가격이 튐)
 *  B. 국내 판매글이 3건 이상이면 국내만 쓴다 (해외 가격은 그래프 참고용)
 *  5건 이상이면 양 끝 1건씩 빼고 중앙값 */
export function webPriceInput(
  items: { price: number; type: "real" | "ask"; platform?: string }[],
  o: { verified: boolean; gradeRange: Grade[]; category: string | null; unverified?: string[]; ledger?: Ledger | null },
): PriceInput {
  // D안(12-04): 같은 모델(LOT·모델 번호) 내 실거래가 3건 이상이면 기준점으로 쓴다. 조회마다 바뀌지 않아 가격이 덜 흔들린다
  const ledger = o.ledger && o.ledger.count >= WEB_SELL.LEDGER_MIN && o.ledger.median > 0 ? o.ledger : null;
  const q = (xs: number[], t: number) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return 0; const i = (s.length - 1) * t, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
  const domestic = items.filter((x) => isDomestic(x.platform));
  const domesticOnly = domestic.length >= WEB_SELL.DOMESTIC_MIN;
  const used = domesticOnly ? domestic : items;
  const soldN = used.filter((x) => x.type === "real").length;
  const askN = used.length - soldN;
  // 12-04: 해외 가격은 국내 시세보다 높게 나오는 경향(일본 28만~31만 vs 국내 22만~24만 사례) → 해외 판매글만 × 해외 보정
  const foreignN = used.filter((x) => isForeign(x.platform)).length;
  // 12-04 수정: 해외 배율을 고정 0.8로 하지 않고 국내 가격에 맞춘다 — 해외가 더 싼 경우(빈티지 리바이스 eBay 등)에 더 깎이던 문제
  //   국내 판매글이 2건 이상이면 배율 = 국내 중앙값 ÷ 해외 중앙값 (0.7~1.2), 0~1건이면 그대로(1.0)
  const adj = (x: { price: number; type: "real" | "ask" }) => (x.type === "real" ? x.price : x.price * WEB_SELL.ASK_DISCOUNT);
  const dList = used.filter((x) => isDomestic(x.platform)).map(adj);
  const dMed = dList.length >= WEB_SELL.CALIBRATE_MIN ? q(dList, 0.5) : 0; // 12-04: 국내 1건으로 맞추면 그 글 하나가 해외 전체를 흔들어서(1.3배 사례) 2건 이상일 때만
  const fMed = q(used.filter((x) => isForeign(x.platform)).map(adj), 0.5);
  const calibrated = dMed > 0 && fMed > 0;
  const factor = calibrated ? Math.min(WEB_SELL.FOREIGN_MAX, Math.max(WEB_SELL.FOREIGN_MIN, dMed / fMed)) : WEB_SELL.FOREIGN_DISCOUNT;
  const foreignFactor = Math.round(factor * 100) / 100;
  const pool = used.map((x) => adj(x) * (isForeign(x.platform) ? foreignFactor : 1));
  // 12-04: 판매글이 3건 미만이면 적정가를 내지 않는다 (2건으로 낸 가격이 터무니없게 낮았던 사례). 같은 모델 장부가 있으면 장부로
  // 12-04: 한 플랫폼에서만 4건 이하가 나오면 적정가를 내지 않는다 (일본 한 곳 4건으로 가격이 튄 사례). 5건 이상이거나 두 곳 이상이면 OK
  const platforms = new Set(used.map((x) => (x.platform ?? "").toLowerCase().replace(/\s/g, "")).filter(Boolean));
  const oneSource = platforms.size === 1 && pool.length < WEB_SELL.ENOUGH; // 12-04 판매자 결정: 한 곳이어도 가격은 낸다 (안내·게이지에만 반영)
  // 12-04 판매자 결정: 판매글이 3건 미만이어도 국내 판매글이 1건 이상이면 '참고가'를 낸다 = 국내 판매글 가격 × 0.9 (판매완료·판매 중 모두)
  const domesticFew = pool.length < WEB_SELL.MIN_ITEMS ? used.filter((x) => isDomestic(x.platform)).map((x) => x.price * WEB_SELL.FEW_DISCOUNT) : [];
  const few = domesticFew.length > 0;
  const basis = pool.length < WEB_SELL.MIN_ITEMS ? domesticFew : pool.length >= WEB_SELL.TRIM_FROM ? [...pool].sort((a, b) => a - b).slice(1, -1) : pool;
  const median = q(basis, 0.5);
  // 웹이 0건이면 장부만으로 (웹 시세가 오기 전 첫 화면도 같은 가격)
  if (!basis.length && ledger) {
    return { median: ledger.median, baseSource: "real", realCount: ledger.count, level: ledger.level, gradeRange: o.gradeRange, category: o.category, unverified: o.unverified, ledger };
  }
  return {
    median: basis.length ? (ledger ? (median + ledger.median) / 2 : median) : null, // 장부가 있으면 웹과 반반
    baseSource: soldN >= WEB_SELL.MIN_SOLD ? "web-sold" : "web-ask",
    realCount: soldN,
    gradeRange: o.gradeRange, category: o.category, unverified: o.unverified,
    web: {
      count: used.length, sold: soldN, ask: askN, verified: o.verified, p25: q(basis, 0.25), p75: q(basis, 0.75), rawMedian: median,
      trimmed: few ? 0 : pool.length - basis.length, few: few ? domesticFew.length : undefined, oneSource, domesticOnly, foreignDropped: items.length - used.length, foreign: foreignN, foreignFactor, foreignCalibrated: calibrated, ...(ledger ? { ledger } : {}),
    },
    ledger,
  };
}

/** (구) 3단계 표기: 게이지 5·4 높음 / 3 보통 / 2·1 낮음 */
export function confidenceOf(p: Parameters<typeof confidenceScore>[0]): Confidence {
  const s = confidenceScore(p).score;
  return s >= 4 ? "high" : s === 3 ? "medium" : "low";
}

export function priceCalc(p: PriceInput): PriceOutput {
  const warnings: string[] = [];
  const score = confidenceScore(p);
  const confidence: Confidence = score.score >= 4 ? "high" : score.score === 3 ? "medium" : "low";
  if (p.median == null) {
    const n = p.web?.count ?? 0;
    const msg = n > 0 && n < WEB_SELL.MIN_ITEMS ? `웹 판매글이 ${n}건뿐이라 적정가를 내지 않았어요 (${WEB_SELL.MIN_ITEMS}건 이상 필요). 상품명을 적고 다시 검수하면 더 찾을 수 있어요` : "시세 근거가 없어 적정가를 내지 않아요";
    return { sell: null, buy: null, confidence: "low", score: { ...score, score: 1 }, multiplier: 1, warnings: [msg] };
  }

  const group = priceGroupOf(p.category);
  const mults = p.gradeRange.map((g) => GRADE_MULTIPLIER[group][g]);
  const multiplier = mults[0];
  const w = p.web;
  const isWeb = p.baseSource === "web-sold" || p.baseSource === "web-ask";
  const rnd = isWeb || p.ledger ? roundWeb : round1000;
  const value = rnd(p.median * multiplier);

  // 범위: 등급 범위 + 신뢰도 폭 중 넓은 쪽. 웹 기준이면 웹 가격 하위 25%~상위 25%도 함께 본다
  const spread = CONFIDENCE.SCORE_SPREAD[score.score];
  const low = rnd(Math.min(...mults.map((m) => p.median! * m), value * (1 - spread), ...(w ? [w.p25 * Math.min(...mults)] : [])));
  const high = rnd(Math.max(...mults.map((m) => p.median! * m), value * (1 + spread), ...(w ? [w.p75 * Math.max(...mults)] : [])));

  // 살 때 (12-03): 내 장부가 아니라 웹 시세 중앙값만 기준으로 한다. 웹 시세가 없으면(아직 안 왔거나 0건) 매입가를 내지 않는다
  // 보수적 판매가 = 웹 시세 × 낮은 쪽 등급 배수와 신뢰도 범위 하단 중 작은 값 × (1 − 게이지 보정)
  const market = p.baseSource === "ask" ? p.median : p.webMedian ?? null;
  const buyBase = market ?? 0;
  const buyLow = Math.min(...mults.map((m) => buyBase * m), buyBase * multiplier * (1 - spread));
  const gaugeCut = BUY_GAUGE_DISCOUNT[score.score] ?? 0;
  const conservative = buyLow * (1 - gaugeCut);
  const margin = (p.category ? CATEGORY_MARGIN[p.category] : undefined) ?? DEFAULT_MARGIN;
  const buyMax = Math.max(0, floor1000(conservative * (1 - margin) - SHIPPING_COST));

  const webLabel = `${w?.domesticOnly ? "국내" : "웹"} ${w?.count ?? 0}건(판매완료 ${w?.sold ?? 0} · 판매 중 ${w?.ask ?? 0}${w?.ask ? `×${WEB_SELL.ASK_DISCOUNT}` : ""}${w?.foreign ? ` · 해외 ${w.foreign}건${(w.foreignFactor ?? WEB_SELL.FOREIGN_DISCOUNT) === 1 ? "(그대로)" : `×${w.foreignFactor ?? WEB_SELL.FOREIGN_DISCOUNT}`}${w.foreignCalibrated ? "(국내 기준 보정)" : ""}` : ""}${w?.trimmed ? ` · 양 끝 ${w.trimmed}건 제외` : ""}) 중앙값`;
  const srcLabel = isWeb && w?.few ? `국내 판매글 ${w.few}건 × ${WEB_SELL.FEW_DISCOUNT} 참고가` : p.baseSource === "real" ? `${p.ledger ? "내 같은 모델 " : ""}실거래 ${p.realCount}건 중앙값`
    : isWeb && w?.ledger ? `(${webLabel} ${won(w.rawMedian)} + 내 실거래 ${w.ledger.count}건 ${won(w.ledger.median)}) ÷ 2 =`
    : isWeb ? webLabel
    : "판매 중 가격(호가) 중앙값";
  if (p.baseSource === "ask") warnings.push("실제 판매 기록이 없어 판매 중인 가격으로 범위를 보여드려요");
  if (isWeb && w?.few) warnings.push(`판매글이 적어 국내 판매글 ${w.few}건 가격의 90%를 참고가로 보여드려요. 상품명을 고쳐 다시 조회하면 더 찾을 수 있어요`);
  if (isWeb && !w?.few && (w?.ask ?? 0) > 0) warnings.push(`판매 중 가격은 실제 팔리는 가격보다 높게 올라오는 경향이 있어 ${Math.round((1 - WEB_SELL.ASK_DISCOUNT) * 100)}% 낮춰 계산했어요`);
  if (isWeb && w?.domesticOnly && w.foreignDropped) warnings.push(`국내 판매글이 충분해 해외 가격 ${w.foreignDropped}건은 계산에서 뺐어요 (그래프에는 표시)`);
  if (!isWeb && score.parts.webAgree === 0) warnings.push("실거래와 웹 시세 차이가 30% 이상이에요. 범위를 넓게 보세요");
  if (isWeb && w?.ledger && Math.abs(w.rawMedian - w.ledger.median) / w.ledger.median >= CONFIDENCE.WEB_DIFF_LOW) warnings.push(`웹 시세와 내 실거래 차이가 커요 (웹 ${won(w.rawMedian)} · 실거래 ${won(w.ledger.median)})`);
  if (p.baseSource === "real" && p.ledger) warnings.push("웹 시세가 아직 없어 내 같은 모델 실거래로 계산했어요");

  return {
    sell: {
      value, low, high,
      // 12-04: 웹 판매글이 5건 미만이면 숫자 하나 대신 범위만 보여준다
      rangeOnly: isWeb && (w?.count ?? 0) < WEB_SELL.ENOUGH && !w?.ledger, // 장부 기준점이 있으면 숫자로
      formula: `${srcLabel} ${won(p.median)} × ${p.gradeRange[0]} ${multiplier}`,
    },
    buy: market == null ? null : {
      max: buyMax,
      formula: `웹 시세 중앙값 ${won(buyBase)} → 보수적 판매가 ${won(round1000(conservative))}${gaugeCut ? ` (게이지 ${score.score}칸 −${Math.round(gaugeCut * 100)}%)` : ""} × (1 − 마진 ${Math.round(margin * 100)}%) − 배송 ${won(SHIPPING_COST)}`,
      base: "web",
      conservative: round1000(conservative),
    },
    confidence, score, multiplier, warnings,
  };
}

/** 해외 직구 도착가 (원). 간이 계산: 과세가격 = 물품가 + 국제배송비 */
export function arrivalPrice(a: {
  priceForeign: number; shippingForeign: number; fx: number;
  itemType: keyof typeof CUSTOMS.DUTY; personalUse: boolean; fromUS: boolean; usdPerForeign?: number;
}): { total: number; duty: number; vat: number; exempt: boolean } {
  const goodsKrw = (a.priceForeign + a.shippingForeign) * a.fx;
  const usd = a.priceForeign * (a.usdPerForeign ?? 1);
  const limit = a.fromUS ? CUSTOMS.EXEMPT_USD_US : CUSTOMS.EXEMPT_USD;
  const exempt = a.personalUse && usd <= limit;
  const duty = exempt ? 0 : goodsKrw * CUSTOMS.DUTY[a.itemType];
  const vat = exempt ? 0 : (goodsKrw + duty) * CUSTOMS.VAT;
  return { total: Math.round(goodsKrw + duty + vat), duty: Math.round(duty), vat: Math.round(vat), exempt };
}
