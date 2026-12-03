// POST /api/web-price  { brand, line, color?, priceInput }
// 검수 결과를 먼저 보여 준 뒤, 화면이 따로 불러오는 웹 시세. 도착하면 '팔 때' 가격·신뢰도 게이지를 웹 시세로 계산해 돌려준다 (12-03: 장부 대신 웹 기준)
import { webPrice } from "@/lib/gemini/webPrice";
import { priceCalc, webPriceInput, type PriceInput } from "@/lib/tools/priceCalc";

export const maxDuration = 75;

export async function POST(req: Request) {
  try {
    const q = await req.json();
    if (!q?.brand || !q?.line) return Response.json({ error: "brand, line이 필요해요" }, { status: 400 });
    const t0 = Date.now();
    const web = await webPrice({ brand: String(q.brand), line: String(q.line), color: q.color ? String(q.color) : undefined, name: q.name ? String(q.name).slice(0, 60) : undefined },
      Number(process.env.WEB_PRICE_TIMEOUT_MS_DEFERRED ?? 60000));
    const base = q.priceInput as PriceInput | undefined;
    // 웹 시세(0건이어도)로 가격 입력을 새로 만든다. 웹 호출 자체가 실패하면 가격은 그대로 둔다
    const priceInput = web && base
      ? webPriceInput(web.items, { verified: !web.loose && web.items.length > 0, gradeRange: base.gradeRange, category: base.category, unverified: base.unverified })
      : null;
    const price = priceInput ? priceCalc(priceInput) : null;
    return Response.json({ web: web ? { median: web.median, items: web.items, sources: web.sources, dropped: web.dropped, loose: web.loose, entry: web.entry } : null, price, priceInput, webMs: Date.now() - t0 });
  } catch (e) {
    console.error("[web-price]", String(e).slice(0, 200));
    return Response.json({ web: null, price: null, priceInput: null, webMs: 0 });
  }
}
