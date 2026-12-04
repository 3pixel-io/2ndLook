// 살 때 (12-03): 마진 공식 대신 '지금 살 수 있는 최저가'를 보여준다
// - 후보: 판매 중(ask)이고 구글 출처 링크가 있는 판매글만 (판매완료는 지금 살 수 없고, 출처 미확인은 믿기 어려움)
// - 비교: 웹 전체 중앙값(판매완료 포함), 우리 등급 기준 적정가(팔 때 추천가)
// 12-04: 판매 상태를 검색 결과로 알 수 없는 사이트 — 팔린 글도 검색에 오래 남고 제목에 판매완료 표시가 없다 (후루츠패밀리에서 팔린 글이 최저가 링크로 걸린 사례)
// 가격 계산에는 그대로 쓰고, '지금 살 수 있는 최저가' 후보에서만 뺀다
const STALE_STATUS = /후루츠|fruits\s*family|fruitsfamily\.com/i;

export interface PriceItem { price: number; type: "real" | "ask"; platform: string; url?: string; date?: string | null }

export interface Lowest {
  best: PriceItem;
  next: PriceItem[];             // 2·3번째로 싼 판매글
  median: number | null;         // 웹 전체 중앙값
  vsMedian: number | null;       // 최저가가 중앙값보다 몇 % 싼지 (음수 = 쌈)
  suspicious: boolean;           // 중앙값의 절반 미만 → 다른 모델·상태일 수 있음
  verdict: "싸게 사는 편" | "적정" | "비싼 편" | null; // 우리 적정가와 비교
}

/** 판매 상태를 검색 결과로 알 수 없는 사이트의 글인지 (후루츠패밀리) */
export const statusUnknown = (x: { platform?: string; url?: string }) => STALE_STATUS.test(`${x.platform ?? ""} ${x.url ?? ""}`);

/** 살 때 목록 (12-04 A안): 판매 중 · 링크 있음, 싼 순서. 후루츠패밀리도 넣되 화면에서 '판매 여부 확인 필요'로 표시 (최저가 큰 글씨에는 안 씀) */
export function buyList<T extends PriceItem>(items: T[]): T[] {
  return items.filter((x) => x.type === "ask" && !!x.url && x.price > 0).sort((a, b) => a.price - b.price);
}

/** 지금 살 수 있는 판매글 (판매 중 · 링크 있음 · 상태를 알 수 없는 사이트 제외), 싼 순서 — 최저가 계산용 */
export function buyableAsks<T extends PriceItem>(items: T[]): T[] {
  return items.filter((x) => x.type === "ask" && !!x.url && x.price > 0 && !STALE_STATUS.test(`${x.platform} ${x.url}`)).sort((a, b) => a.price - b.price);
}

export function lowestAsk(items: PriceItem[], fairValue?: number | null): Lowest | null {
  const asks = buyableAsks(items);
  if (!asks.length) return null;
  const all = items.map((x) => x.price).filter((p) => p > 0).sort((a, b) => a - b);
  const median = all.length ? (all.length % 2 ? all[(all.length - 1) / 2] : (all[all.length / 2 - 1] + all[all.length / 2]) / 2) : null;
  const best = asks[0];
  const vsMedian = median ? Math.round(((best.price - median) / median) * 100) : null;
  let verdict: Lowest["verdict"] = null;
  if (fairValue) {
    const r = best.price / fairValue;
    verdict = r <= 0.9 ? "싸게 사는 편" : r <= 1.1 ? "적정" : "비싼 편";
  }
  return { best, next: asks.slice(1, 3), median, vsMedian, suspicious: median != null && best.price < median * 0.5, verdict };
}
