// POST /api/web-price  { brand, line, color?, realMedian? }
// 검수 결과를 먼저 보여 준 뒤, 화면이 따로 불러오는 웹 시세 (검수를 기다리게 하지 않음)
import { webPrice } from "@/lib/gemini/webPrice";
import { CONFIDENCE } from "@/lib/config";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const q = await req.json();
    if (!q?.brand || !q?.line) return Response.json({ error: "brand, line이 필요해요" }, { status: 400 });
    const t0 = Date.now();
    const web = await webPrice({ brand: String(q.brand), line: String(q.line), color: q.color ? String(q.color) : undefined },
      Number(process.env.WEB_PRICE_TIMEOUT_MS_DEFERRED ?? 45000));
    const warnings: string[] = [];
    const real = Number(q.realMedian);
    if (web?.median && real > 0 && Math.abs(web.median - real) / real >= CONFIDENCE.WEB_DIFF_LOW)
      warnings.push("실거래와 웹 시세 차이가 30% 이상이에요. 범위를 넓게 보세요");
    return Response.json({ web: web ? { median: web.median, items: web.items } : null, webMs: Date.now() - t0, warnings });
  } catch (e) {
    console.error("[web-price]", String(e).slice(0, 200));
    return Response.json({ web: null, webMs: 0, warnings: [] });
  }
}
