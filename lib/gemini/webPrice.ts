// 호출 B: 구글 검색 그라운딩으로 공개 시세 찾기 (항상 호출, 실거래가 있으면 화면에서 나중에 덧붙임)
// 모델이 적어 준 가격은 검색 출처와 맞춰 본 뒤에만 쓴다 (lib/tools/webVerify.ts)
import { gemini, isRetryable, sleep } from "./client";
import { median as mid, verifyWebItems, type GroundingChunk } from "../tools/webVerify";

export interface WebPrice { price: number; type: "real" | "ask"; platform: string; url?: string; date?: string | null } // date: 판매완료일 또는 등록일 (YYYY-MM-DD)

const MODEL_TEXT = () => process.env.GEMINI_MODEL_TEXT || "gemini-3.5-flash-lite";

export async function webPrice(q: { brand: string; line: string; color?: string; type?: string }, timeoutMs = Number(process.env.WEB_PRICE_TIMEOUT_MS ?? 10000)): Promise<{ items: WebPrice[]; median: number | null; sources: number; dropped: number; loose: boolean } | null> {
  const query = [q.brand, q.line, q.color, "중고"].filter(Boolean).join(" ");
  // 검색이 실제로 일어나게: 먼저 검색하라고 하고, 출력 형식은 마지막에만 제한한다 ("JSON만 출력"이 맨 앞이면 검색을 건너뛰는 경우가 있었음)
  const prompt = `구글 검색으로 "${query} 판매" "${query} 가격"을 검색해서, 검색 결과에서 찾은 페이지만 근거로 쓴다. 기억으로 답하지 않는다.
"${query}" 의 국내 중고 시세를 번개장터, 후루츠패밀리, 당근, 크림, eBay 같은 공개 페이지에서 찾아라.
판매완료(sold)는 type "real", 판매 중은 type "ask"로 구분한다. 가격은 원화 정수(해외는 1달러=1400원으로 환산).
date는 판매완료일(real) 또는 등록일(ask)을 "YYYY-MM-DD"로 적는다. 페이지에서 날짜를 확인할 수 없으면 null로 두고 지어내지 않는다. 최근 1년 안의 것을 우선한다. url은 검색 결과에서 실제로 본 상품 페이지 주소만 적고, 같은 상품을 두 번 적지 않는다. 다른 모델·다른 품목(예: 같은 브랜드 다른 옷)은 넣지 않는다.
검색을 마친 뒤, 답의 마지막에 아래 형식의 JSON 배열을 \`\`\`json 코드 블록으로 붙인다 (최대 8개, 찾지 못하면 []):
[{"price": 98000, "type": "real", "platform": "번개장터", "url": "https://...", "date": "2026-10-23"}]`;

  const t0 = Date.now();
  const call = async () => {
    // 생각 수준은 기본으로 두고(낮추면 검색을 건너뛰는 경우가 있었음), WEB_THINKING_LEVEL을 지정했을 때만 바꾼다
    let fast = !!process.env.WEB_THINKING_LEVEL && process.env.WEB_THINKING_LEVEL !== "off";
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        // 구글 문서 권장: 검색 그라운딩은 온도 1.0
        const config: any = { tools: [{ googleSearch: {} }], temperature: 1.0 };
        if (fast) config.thinkingConfig = { thinkingLevel: process.env.WEB_THINKING_LEVEL };
        const res = await gemini().models.generateContent({
          model: MODEL_TEXT(),
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config,
        });
        // 코드 블록 안의 JSON을 먼저, 없으면 [{ … }] 모양을 찾는다 (본문의 [1] 같은 인용 표시는 건너뜀)
        const text = res.text ?? "";
        const m = text.match(/```json\s*(\[[\s\S]*?\])\s*```/)?.slice(1) ?? text.match(/\[\s*\{[\s\S]*\}\s*\]|\[\s*\]/);
        let arr: WebPrice[] = [];
        try { arr = m ? JSON.parse(m[0]) : []; } catch { console.warn("[web] JSON 읽기 실패"); }
        const clean = arr
          .filter((x) => Number.isFinite(x.price) && x.price > 1000 && x.price < 10_000_000)
          .map((x) => ({ ...x, type: x.type === "real" ? "real" as const : "ask" as const,
            date: typeof x.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && !Number.isNaN(Date.parse(x.date)) && Date.parse(x.date) <= Date.now() ? x.date : null }));
        // 검색 출처와 맞춰 보기: 실제로 검색에서 본 사이트의 가격만 남긴다
        const gm = (res as any).candidates?.[0]?.groundingMetadata ?? {};
        const chunks = (gm.groundingChunks ?? []) as GroundingChunk[];
        const queries = (gm.webSearchQueries ?? []) as string[];
        const searched = chunks.length > 0 || queries.length > 0 || !!gm.searchEntryPoint;
        console.log(`[web] 검색 정보: ${Object.keys(gm).join(",") || "없음"} · 검색어 ${queries.length}개 · 출처 ${chunks.length}개`);
        const v = verifyWebItems(clean, chunks, searched);
        console.log(`[web] ${MODEL_TEXT()} 응답 ${Date.now() - t0}ms, JSON ${m ? "있음" : "없음"}, 검색 출처 ${chunks?.length ?? 0}개(사이트 ${v.siteList.join(",") || "없음"}), 가격 ${v.items.length}/${arr.length}건${v.loose ? " (느슨한 검증)" : ""}${v.unmatched.length ? ` · 출처 불일치: ${v.unmatched.join(",")}` : ""}`);
        return { items: v.items, median: mid(v.items.map((x) => x.price)), sources: v.sources, dropped: arr.length - v.items.length, loose: v.loose };
      } catch (e) {
        console.warn(`[web] ${MODEL_TEXT()} 실패 ${Date.now() - t0}ms: ${String((e as any)?.message ?? e).slice(0, 150)}`);
        if (fast && /thinking/i.test(String((e as any)?.message))) { fast = false; continue; } // 이 모델이 설정을 모르면 빼고 다시
        if (isRetryable(e)) { await sleep(2000); continue; }
        return null;
      }
    }
    return null;
  };

  // 시간이 넘으면 웹 시세 없이 진행
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((r) => { timer = setTimeout(() => { console.warn(`[web] ${timeoutMs}ms 안에 응답 없음 → 웹 시세 없이 진행`); r(null); }, timeoutMs); });
  return Promise.race([call(), timeout]).finally(() => clearTimeout(timer)); // 응답이 오면 타이머를 꺼서 잘못된 '응답 없음' 기록을 막는다
}
