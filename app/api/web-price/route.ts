// POST /api/web-price  { brand, line, color?, priceInput }
// 12-04: 구글 검색은 한·영·일 세 검색어로, eBay(공식 API)는 따로 붙여 보낸다 (적정가 계산에는 eBay 제외)
// 검수 결과를 먼저 보여 준 뒤, 화면이 따로 불러오는 웹 시세. 도착하면 '팔 때' 가격·신뢰도 게이지를 웹 시세로 계산해 돌려준다 (12-03: 장부 대신 웹 기준)
import { webPrice } from "@/lib/gemini/webPrice";
import { priceCalc, webPriceInput, type PriceInput } from "@/lib/tools/priceCalc";

export const maxDuration = 75;

export async function POST(req: Request) {
  try {
    const q = await req.json();
    if (!q?.brand || !q?.line) return Response.json({ error: "brand, line이 필요해요" }, { status: 400 });
    const t0 = Date.now();
    const web = await webPrice({ brand: String(q.brand), line: String(q.line), color: q.color ? String(q.color) : undefined, name: q.name ? String(q.name).slice(0, 60) : undefined, era: q.era ? String(q.era).slice(0, 4) : undefined, year: q.year ? String(q.year).slice(0, 4) : undefined, type: q.type ? String(q.type).slice(0, 10) : undefined,
      queries: q.queries && typeof q.queries === "object" ? { ko: String(q.queries.ko ?? "").slice(0, 60), en: String(q.queries.en ?? "").slice(0, 60), ja: String(q.queries.ja ?? "").slice(0, 60) } : undefined },
      Number(process.env.WEB_PRICE_TIMEOUT_MS_DEFERRED ?? 60000));
    const base = q.priceInput as PriceInput | undefined;
    // 웹 시세(0건이어도)로 가격 입력을 새로 만든다. 웹 호출 자체가 실패하면 가격은 그대로 둔다
    // 웹 호출이 실패해도 같은 모델 실거래가 3건 이상이면 그걸로 가격을 낸다 (12-04)
    const priceInput = base && (web || base.ledger)
      ? webPriceInput(web?.items ?? [], { verified: !!web && !web.loose && web.items.length > 0, gradeRange: base.gradeRange, category: base.category, unverified: base.unverified, ledger: base.ledger })
      : null;
    const price = priceInput ? priceCalc(priceInput) : null;
    return Response.json({ web: web ? { median: web.median, items: web.items, sources: web.sources, dropped: web.dropped, loose: web.loose, entry: web.entry, entryCount: web.entryCount ?? (web.entry ? 1 : 0), queries: web.queries, ebay: web.ebay ?? null } : null, price, priceInput, webMs: Date.now() - t0 });
  } catch (e) {
    console.error("[web-price]", String(e).slice(0, 200));
    return Response.json({ web: null, price: null, priceInput: null, webMs: 0 });
  }
}
