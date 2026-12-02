// 시세 조회 도구 — 실거래 장부에서 같은 종류를 걸러 중앙값을 낸다 (PRD 7.2)
import { BRAND_ALIAS, COLOR_KEYWORDS, LOOKUP } from "../config";
import type { LookupQuery, LookupResult, Trade } from "../types";

const norm = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");

export function normBrand(b: string): string {
  const key = b.trim().toLowerCase();
  return norm(BRAND_ALIAS[key] ?? key);
}

/** "B11 Carpenter Pant" → ["b11"], "501xx" → ["501xx"] : 숫자가 들어간 모델 코드만 뽑는다 */
export function modelCodes(line?: string): string[] {
  if (!line) return [];
  return (line.toLowerCase().match(/[a-z]*\d+[a-z]*/g) ?? []).filter((t) => t.length >= 2);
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

  // 1순위: 모델 코드(501, B11) / 2순위: 품목 단어(후드집업 등)가 상품명에 있으면
  const codes = modelCodes(q.line);
  const words = codes.length ? codes : (q.line ?? "").toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
  const byLine = words.length
    ? byBrand.filter((t) => words.some((c) => t.name.toLowerCase().includes(c)))
    : [];

  let level: LookupResult["level"] = "none";
  let pool: Trade[] = [];
  if (byLine.length > 0) { level = "line"; pool = byLine; }
  else if (byBrand.length > 0) { level = "brand"; pool = byBrand; }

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
