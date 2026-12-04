// eBay Browse API (공식 API) — 해외 판매중 시세 참고용 (12-04)
// 약관(eBay API License Agreement) 지키는 법:
//  - eBay 판매글은 다른 사이트 시세와 섞지 않고 '따로' 보여준다 (Public Display: 다른 판매글과 시각적으로 분리)
//  - 저장·캐시하지 않는다. 요청할 때마다 새로 받아 그 화면에만 보여준다 (6시간 최신성 조건 자동 충족)
//  - eBay 가격으로 eBay 판매가를 정해 주는 데 쓰지 않는다 → 세컨룩 적정가 계산에는 넣지 않고 참고로만 보여준다
// 키: EBAY_CLIENT_ID / EBAY_CLIENT_SECRET (.env.local, Cloud Run 환경변수에만. 없으면 조용히 건너뜀)
import { USD } from "./webParse";

export interface EbayItem { price: number; amount: string; title: string; url: string; condition?: string; date?: string | null }
export interface EbayResult { items: EbayItem[]; median: number | null; total: number; query: string }

// 원화 환산 (대략): 다른 통화로 오면 이 표로, 표에 없으면 버린다
const KRW: Record<string, number> = { USD, EUR: 1500, GBP: 1750, JPY: 9, CAD: 1000, AUD: 900 };

let cached: { token: string; exp: number } | null = null; // 앱 토큰(우리 키로 받은 접근 토큰)만 메모리에 잠깐. eBay 데이터는 저장 안 함

export const ebayEnabled = () => !!(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET);

async function appToken(signal: AbortSignal): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const basic = Buffer.from(`${process.env.EBAY_CLIENT_ID}:${process.env.EBAY_CLIENT_SECRET}`).toString("base64");
  const res = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST", signal,
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials&scope=" + encodeURIComponent("https://api.ebay.com/oauth/api_scope"),
  });
  if (!res.ok) throw new Error(`eBay 토큰 ${res.status}`);
  const j: any = await res.json();
  cached = { token: j.access_token, exp: Date.now() + Number(j.expires_in ?? 7200) * 1000 };
  return cached.token;
}

/** 제목 비교용: 소문자, 기호 제거 ("Levi's" → "levis") */
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "");

/** 브랜드 첫 단어가 제목에 있는 판매글만 (다른 물건 거르기) */
export function relevant(title: string, brand: string): boolean {
  const key = norm(brand).split(" ").find((w) => w.length >= 3);
  return !key || norm(title).replace(/ /g, "").includes(key);
}

export function toItems(summaries: any[], brand: string): EbayItem[] {
  const out: EbayItem[] = [];
  for (const s of summaries ?? []) {
    const cur = String(s?.price?.currency ?? "");
    const v = Number(s?.price?.value);
    if (!KRW[cur] || !Number.isFinite(v) || v <= 0 || !s?.itemWebUrl) continue;
    if (!relevant(String(s.title ?? ""), brand)) continue;
    out.push({
      price: Math.round((v * KRW[cur]) / 100) * 100, amount: `${cur === "USD" ? "$" : cur + " "}${v}`,
      title: String(s.title ?? "").slice(0, 80), url: String(s.itemWebUrl), condition: s.condition ? String(s.condition) : undefined,
      date: typeof s.itemCreationDate === "string" ? s.itemCreationDate.slice(0, 10) : null,
    });
  }
  // 중앙값의 1/3 미만·3배 초과는 다른 물건(부품, 묶음 등)으로 보고 뺀다
  if (out.length >= 4) {
    const mid = [...out].map((x) => x.price).sort((a, b) => a - b)[out.length >> 1];
    return out.filter((x) => x.price >= mid / 3 && x.price <= mid * 3);
  }
  return out;
}

/** 영문 검색어로 eBay 중고 판매중 목록 (즉시 구매만). 키가 없거나 실패하면 null */
export async function ebaySearch(query: string, brand: string, ms = 8000): Promise<EbayResult | null> {
  if (!ebayEnabled() || !query.trim()) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const t0 = Date.now();
  try {
    const token = await appToken(ctl.signal);
    const url = "https://api.ebay.com/buy/browse/v1/item_summary/search?" + new URLSearchParams({
      q: query.slice(0, 100), limit: "30", filter: "conditions:{USED},buyingOptions:{FIXED_PRICE}",
    });
    const res = await fetch(url, { signal: ctl.signal, headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": process.env.EBAY_MARKETPLACE || "EBAY_US" } });
    if (res.status === 401) cached = null; // 토큰 만료면 다음에 새로
    if (!res.ok) throw new Error(`eBay 검색 ${res.status}`);
    const j: any = await res.json();
    const items = toItems(j.itemSummaries ?? [], brand).slice(0, 10);
    const ps = items.map((x) => x.price).sort((a, b) => a - b);
    const median = !ps.length ? null : ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2;
    console.log(`[ebay] "${query}" ${Date.now() - t0}ms · 전체 ${j.total ?? 0}건 · 표시 ${items.length}건`);
    return { items, median, total: Number(j.total ?? 0), query };
  } catch (e) {
    console.warn(`[ebay] 실패 ${Date.now() - t0}ms: ${String((e as any)?.message ?? e).slice(0, 120)}`);
    return null;
  } finally { clearTimeout(t); }
}
