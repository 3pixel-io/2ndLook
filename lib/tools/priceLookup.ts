// 시세 조회 도구 — 실거래 장부에서 같은 종류를 걸러 중앙값을 낸다 (PRD 7.2)
import { BRAND_ALIAS, COLOR_KEYWORDS, LOOKUP, NON_LVC_LOTS } from "../config";
import type { LookupQuery, LookupResult, Trade } from "../types";

const norm = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");

export function normBrand(b: string): string {
  const key = b.trim().toLowerCase();
  return norm(BRAND_ALIAS[key] ?? key);
}

/**
 * "B11 Carpenter Pant" → ["b11"], "501xx" → ["501xx"] : 숫자가 들어간 모델 코드만 뽑는다
 * 5자리 LOT(55501, 40517, 70646)는 기본 모델의 한 종류라 뒤 3자리(501, 517, 646)도 함께 뽑는다
 */
export function modelCodes(line?: string): string[] {
  if (!line) return [];
  const codes = (line.toLowerCase().match(/[a-z]*\d+[a-z]*/g) ?? []).filter((t) => t.length >= 2);
  const out: string[] = [];
  for (const c of codes) {
    out.push(c);
    if (/^\d{5}$/.test(c)) out.push(c.slice(-3));
  }
  return [...new Set(out)];
}

/** LVC 복각인지: 이름에 LVC·복각이 있거나, 예외 목록에 없는 5자리 LOT가 있으면 LVC */
export function isLvcName(s: string): boolean {
  const t = s.toLowerCase();
  if (/lvc|복각/.test(t)) return true;
  const lots = t.match(/(?<!\d)\d{5}(?!\d)/g) ?? [];
  return lots.some((l) => !NON_LVC_LOTS.includes(l) && !l.startsWith("00")); // 00501 같은 일반 제품 코드는 LVC 아님
}

/**
 * 화면·시세용 모델 번호 정리 (12-03 결정)
 * - LVC 복각(또는 특수 모델)만 5자리 LOT 유지: "LVC 70646"
 * - 그 외 리바이스 5자리 LOT은 뒤 3자리 기본 모델로: "20517" → "517", "00501" → "501"
 */
export function normalizeLine(brand: string, line: string): string {
  if (!line || normBrand(brand) !== normBrand("Levi's")) return line;
  if (isLvcName(line)) return /lvc/i.test(line) ? line : `LVC ${line}`.trim();
  return line.replace(/(?<!\d)\d{2}(\d{3})(?!\d)/g, "$1").replace(/\s+/g, " ").trim();
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function colorWords(color?: string): string[] {
  if (!color) return [];
  const c = color.trim().toLowerCase();
  for (const [key, words] of Object.entries(COLOR_KEYWORDS)) {
    if (key === c || words.includes(c)) return words;
  }
  return [c];
}

export function priceLookup(trades: Trade[], q: LookupQuery): LookupResult {
  const brand = normBrand(q.brand);
  const sold = trades.filter((t) => t.status === "판매완료" && t.price > 0);
  const byBrand = sold.filter((t) => {
    const b = normBrand(t.brand);
    return b.length > 0 && (b === brand || b.includes(brand) || brand.includes(b));
  });

  // 1순위: 같은 LOT(55501) / 2순위: 같은 기본 모델(501) / 3순위: 품목 단어(후드집업) / 4순위: 브랜드
  const codes = modelCodes(q.line);
  const lots = codes.filter((c) => /^\d{5}$/.test(c));
  const isLvc = isLvcName(q.line ?? "");
  const has = (t: Trade, w: string) => t.name.toLowerCase().includes(w);

  let level: LookupResult["level"] = "none";
  let pool: Trade[] = [];
  const byLot = lots.length ? byBrand.filter((t) => lots.some((l) => has(t, l))) : [];
  if (byLot.length > 0) { level = "lot"; pool = byLot; }
  else {
    const words = codes.length ? codes : (q.line ?? "").toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
    let byLine = words.length ? byBrand.filter((t) => words.some((c) => has(t, c))) : [];
    // LVC 복각과 일반 빈티지는 시세가 달라서 섞지 않는다 (있을 때만 좁힘)
    if (byLine.length) {
      const lvc = byLine.filter((t) => isLvcName(t.name));
      if (isLvc && lvc.length > 0) byLine = lvc;
      else if (!isLvc && lvc.length < byLine.length) byLine = byLine.filter((t) => !isLvcName(t.name));
    }
    if (byLine.length > 0) { level = "line"; pool = byLine; }
    else if (byBrand.length > 0) { level = "brand"; pool = byBrand; }
  }

  // 같은 색상이 충분하면 색상으로 좁힘
  let colorMatched = false;
  const cw = colorWords(q.color);
  if (cw.length && pool.length) {
    const byColor = pool.filter((t) => cw.some((w) => t.name.toLowerCase().includes(w)));
    if (byColor.length >= LOOKUP.MIN_COLOR_MATCH) { pool = byColor; colorMatched = true; }
  }

  // 이상치 제거: 중앙값의 0.5배 미만, 2배 초과
  const m0 = median(pool.map((t) => t.price));
  const kept = m0 == null ? [] : pool.filter((t) => t.price >= m0 * LOOKUP.OUTLIER_LOW && t.price <= m0 * LOOKUP.OUTLIER_HIGH);

  const samples = [...kept]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, LOOKUP.SAMPLE_SIZE)
    .map(({ date, name, price, platform }) => ({ date, name, price, platform }));

  return {
    level,
    lotMissed: lots.length > 0 && level !== "lot",
    median: median(kept.map((t) => t.price)),
    count: kept.length,
    removed: pool.length - kept.length,
    colorMatched,
    category: mode(kept.map((t) => t.category)),
    samples,
  };
}

function mode(xs: string[]): string | null {
  const c = new Map<string, number>();
  xs.forEach((x) => c.set(x, (c.get(x) ?? 0) + 1));
  let best: string | null = null, n = 0;
  c.forEach((v, k) => { if (v > n) { best = k; n = v; } });
  return best;
}
