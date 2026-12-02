// 호출 B: 구글 검색 그라운딩으로 공개 시세 찾기 (실거래 근거가 부족할 때만 호출)
import { gemini, isRetryable, sleep } from "./client";

export interface WebPrice { price: number; type: "real" | "ask"; platform: string; url?: string }

const MODEL_TEXT = () => process.env.GEMINI_MODEL_TEXT || "gemini-3.5-flash-lite";

export async function webPrice(q: { brand: string; line: string; color?: string; type?: string }, timeoutMs = Number(process.env.WEB_PRICE_TIMEOUT_MS ?? 10000)): Promise<{ items: WebPrice[]; median: number | null } | null> {
  const query = [q.brand, q.line, q.color, "중고"].filter(Boolean).join(" ");
  const prompt = `"${query}" 의 국내 중고 시세를 번개장터, 후루츠패밀리, 당근, 크림, eBay 같은 공개 페이지에서 찾아라.
판매완료(sold)는 type "real", 판매 중은 type "ask"로 구분한다. 가격은 원화 정수(해외는 1달러=1400원으로 환산).
설명 없이 JSON 배열만 출력: [{"price": 98000, "type": "real", "platform": "번개장터", "url": "https://..."}] 최대 8개. 찾지 못하면 [].`;

  const call = async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await gemini().models.generateContent({
          model: MODEL_TEXT(),
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: { tools: [{ googleSearch: {} }] },
        });
        const m = (res.text ?? "").match(/\[[\s\S]*\]/);
        const arr: WebPrice[] = m ? JSON.parse(m[0]) : [];
        const items = arr.filter((x) => Number.isFinite(x.price) && x.price > 1000 && x.price < 10_000_000);
        const ps = items.map((x) => x.price).sort((a, b) => a - b);
        const median = ps.length ? (ps.length % 2 ? ps[(ps.length - 1) / 2] : (ps[ps.length / 2 - 1] + ps[ps.length / 2]) / 2) : null;
        return { items, median };
      } catch (e) {
        if (isRetryable(e)) { await sleep(2000); continue; }
        return null;
      }
    }
    return null;
  };

  // 시간이 넘으면 웹 시세 없이 진행
  return Promise.race([call(), new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))]);
}
