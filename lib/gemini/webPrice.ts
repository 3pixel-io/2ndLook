// 호출 B: 웹 시세 (항상 호출, 실거래가 있으면 화면에서 나중에 덧붙임)
// 12-03 2단계 방식: 한 번에 "검색 + JSON"을 시키면 검색을 건너뛰는 일이 많아서 나눈다
//   ① 검색: 구글 검색을 켜고 판매글을 글로 나열만 하게 한다 (형식 요구 없음 → 실제로 검색할 가능성이 큼)
//   ② 정리: 검색은 끄고 ①의 답 + 구글 출처 목록을 JSON으로 정리. 판매글마다 출처 번호를 붙여 링크는 구글 출처에서 가져온다
// 약관(Google Cloud 서비스 약관 20(k)): 결과는 질문한 사용자 화면에만, 저장·캐시·클릭 추적 금지
import { gemini, isRetryable, sleep } from "./client";
import { attachSources, median as mid, type GroundingChunk } from "../tools/webVerify";
import { cleanName } from "../tools/searchQuery";
import { parseListings, type GroundingSupport } from "../tools/webParse";

export interface WebPrice { price: number; type: "real" | "ask"; platform: string; url?: string; date?: string | null } // date: 판매완료일 또는 등록일 (YYYY-MM-DD)

const MODEL_TEXT = () => process.env.GEMINI_MODEL_TEXT || "gemini-3.5-flash";
const EXTRACT_MS = 10000; // ② 정리 단계에 남겨 둘 시간

const withTimeout = <T>(p: Promise<T>, ms: number, label: string) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`TIMEOUT ${label} ${ms}ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });

/** ① 검색: 판매글을 글로 나열 */
async function searchStep(query: string, ms: number) {
  // 속도(12-03): 검색 횟수를 3번 이내로 묶고(11~21번 → 3번), 답을 정해진 한 줄 형식으로 받아 코드로 바로 읽는다
  const prompt = `구글 검색으로 "${query}" 판매글을 찾아라. 검색은 3번 이내로 한다: ① "${query}" ② "${query} 판매완료" ③ 필요하면 영어로 eBay sold.
번개장터, 후루츠패밀리, 당근, 크림, eBay 같은 중고 거래 페이지를 우선하고, 가능하면 8개 이상 찾는다.
설명 없이 판매글마다 정확히 이 형식으로 한 줄씩만 적는다:
플랫폼 | 가격 | 판매완료 또는 판매중 | 날짜(YYYY-MM-DD, 없으면 -) | 상품명
예: 번개장터 | 85,000원 | 판매중 | - | 리바이스 501 USA 32
검색 결과에서 본 것만 적고 기억으로 쓰지 않는다. 다른 모델이나 다른 품목은 빼고, 최대 12줄. 못 찾으면 "없음"이라고만 적는다.`;
  let thinking = process.env.WEB_THINKING_LEVEL ?? "low"; // 검색 단계는 빠르게
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const config: any = { tools: [{ googleSearch: {} }], temperature: 1.0 };
      if (thinking && thinking !== "off") config.thinkingConfig = { thinkingLevel: thinking };
      const res: any = await withTimeout(gemini().models.generateContent({ model: MODEL_TEXT(), contents: [{ role: "user", parts: [{ text: prompt }] }], config }), ms, "검색");
      const gm = res.candidates?.[0]?.groundingMetadata ?? {};
      // entry = 구글 검색 추천(Search Suggestions) HTML. 약관상 검색 결과와 함께 그대로 보여줘야 한다
      return { text: String(res.text ?? ""), chunks: (gm.groundingChunks ?? []) as GroundingChunk[], supports: (gm.groundingSupports ?? []) as GroundingSupport[], queries: (gm.webSearchQueries ?? []) as string[], entry: (gm.searchEntryPoint?.renderedContent ?? null) as string | null };
    } catch (e) {
      const msg = String((e as any)?.message ?? e);
      if (thinking !== "off" && /thinking/i.test(msg)) { thinking = "off"; continue; } // 이 모델이 생각 설정을 모르면 빼고 다시
      if (isRetryable(e) && !/TIMEOUT/.test(msg)) { await sleep(2000); continue; }
      throw e;
    }
  }
  throw new Error("검색 단계 실패");
}

/** ② 정리: 검색 없이 JSON으로 (출처 번호 포함) */
async function extractStep(text: string, chunks: GroundingChunk[], ms: number) {
  const list = chunks.map((c, i) => `[${i}] ${c.web?.title ?? ""}`).join("\n") || "(출처 목록 없음)";
  const prompt = `아래 '검색 답변'에 나온 판매글만 JSON 배열로 정리한다. 답변에 없는 판매글은 만들지 않는다.
- price: 원화 정수 (달러는 1달러=1400원, 엔은 100엔=900원으로 환산)
- type: 판매완료면 "real", 판매 중이면 "ask"
- platform: 번개장터, 후루츠패밀리, 당근, 크림, eBay 등
- date: 답변에 날짜가 있으면 "YYYY-MM-DD", 없으면 null
- source: 그 판매글이 나온 '출처 목록'의 번호. 확실하지 않으면 null

검색 답변:
${text.slice(0, 6000)}

출처 목록:
${list}`;
  const schema = {
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties: {
        price: { type: "NUMBER" }, type: { type: "STRING", enum: ["real", "ask"] }, platform: { type: "STRING" },
        date: { type: "STRING", nullable: true }, source: { type: "INTEGER", nullable: true },
      },
      required: ["price", "type", "platform"],
    },
  };
  // 정리는 형식만 맞추는 일이라 생각을 짧게 (12-03: 기본값이면 9초 → low로 단축). 모델이 설정을 모르면 빼고 다시
  const call = (thinking: boolean) => withTimeout(gemini().models.generateContent({
    model: MODEL_TEXT(), contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) } as any,
  }), ms, "정리");
  let res: any;
  try { res = await call(true); } catch (e) { if (/thinking/i.test(String((e as any)?.message ?? e))) res = await call(false); else throw e; }
  try { return JSON.parse(res.text ?? "[]") as any[]; } catch { return []; }
}

export async function webPrice(q: { brand: string; line: string; color?: string; type?: string; name?: string }, timeoutMs = Number(process.env.WEB_PRICE_TIMEOUT_MS ?? 20000)): Promise<{ items: WebPrice[]; median: number | null; sources: number; dropped: number; loose: boolean; entry: string | null } | null> {
  // 판매자가 상품명을 적었으면 그걸 검색어 중심으로 (브랜드가 빠져 있으면 앞에 붙임)
  const named = q.name ? cleanName(q.name) : "";
  const withBrand = named && q.brand && !named.toLowerCase().includes(q.brand.toLowerCase().split(" ")[0]) ? `${q.brand} ${named}` : named;
  const query = (withBrand || [q.brand, q.line, q.color].filter(Boolean).join(" ")) + " 중고";
  const t0 = Date.now();
  try {
    const s = await searchStep(query, Math.max(5000, timeoutMs - EXTRACT_MS));
    const t1 = Date.now();
    console.log(`[web] ① 검색 "${query}" ${t1 - t0}ms · 검색어 ${s.queries.length}개 · 출처 ${s.chunks.length}개 · 답변 ${s.text.length}자`);
    if (/^\s*없음\s*$/.test(s.text) || !s.text.trim()) return { items: [], median: null, sources: s.chunks.length, dropped: 0, loose: false, entry: s.entry };
    // ② 정리: 먼저 코드로 읽는다(즉시). 형식을 안 지켜 2건 미만이면 그때만 AI 정리로
    let raw = parseListings(s.text, s.supports);
    let how = "코드";
    if (raw.length < 2) { raw = await extractStep(s.text, s.chunks, Math.max(3000, timeoutMs - (t1 - t0))); how = "AI"; }
    const v = attachSources(raw, s.chunks);
    console.log(`[web] ② 정리(${how}) ${Date.now() - t1}ms · 가격 ${v.items.length}/${raw.length}건${v.loose ? " (출처 미확인)" : " (출처 확인)"}`);
    return { items: v.items, median: mid(v.items.map((x) => x.price)), sources: s.chunks.length, dropped: v.dropped, loose: v.loose, entry: s.entry };
  } catch (e) {
    console.warn(`[web] 실패 ${Date.now() - t0}ms: ${String((e as any)?.message ?? e).slice(0, 150)} → 웹 시세 없이 진행`);
    return null;
  }
}
