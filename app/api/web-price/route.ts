// POST /api/web-price  { brand, line, color?, priceInput }
// 검수 결과를 먼저 보여 준 뒤, 화면이 따로 불러오는 웹 시세. 도착하면 가격·신뢰도 게이지를 다시 계산해 돌려준다
import { webPrice } from "@/lib/gemini/webPrice";
import { priceCalc, type PriceInput } from "@/lib/tools/priceCalc";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const q = await req.json();
    if (!q?.brand || !q?.line) return Response.json({ error: "brand, line이 필요해요" }, { status: 400 });
    const t0 = Date.now();
    const web = await webPrice({ brand: String(q.brand), line: String(q.line), color: q.color ? String(q.color) : undefined },
      Number(process.env.WEB_PRICE_TIMEOUT_MS_DEFERRED ?? 45000));
    // 웹 시세를 반영해 가격·게이지 다시 계산 (④ 웹 일치 칸)
    const input = q.priceInput as PriceInput | undefined;
    const price = input && web?.median ? priceCalc({ ...input, webMedian: web.median }) : null;
    return Response.json({ web: web ? { median: web.median, items: web.items, sources: web.sources, dropped: web.dropped, loose: web.loose } : null, price, webMs: Date.now() - t0 });
  } catch (e) {
    console.error("[web-price]", String(e).slice(0, 200));
    return Response.json({ web: null, price: null, webMs: 0 });
  }
}
