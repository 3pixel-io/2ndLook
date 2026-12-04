// 호출 B: 웹 시세 (항상 호출, 실거래가 있으면 화면에서 나중에 덧붙임)
// 12-03 2단계 방식: 한 번에 "검색 + JSON"을 시키면 검색을 건너뛰는 일이 많아서 나눈다
//   ① 검색: 구글 검색을 켜고 판매글을 글로 나열만 하게 한다 (형식 요구 없음 → 실제로 검색할 가능성이 큼)
//   ② 정리: 검색은 끄고 ①의 답 + 구글 출처 목록을 JSON으로 정리. 판매글마다 출처 번호를 붙여 링크는 구글 출처에서 가져온다
// 약관(Google Cloud 서비스 약관 20(k)): 결과는 질문한 사용자 화면에만, 저장·캐시·클릭 추적 금지
import { gemini, isRetryable, sleep } from "./client";
import { attachSources, median as mid, type GroundingChunk } from "../tools/webVerify";
import { broadenQuery, cleanName, keyTokens, relevantTitle, shortKo, withEra } from "../tools/searchQuery";
import { parseListings, type GroundingSupport } from "../tools/webParse";
import { ebaySearch, type EbayResult } from "../tools/ebay";
import { isDomestic } from "../tools/priceCalc";

export interface WebPrice { price: number; type: "real" | "ask"; platform: string; url?: string; date?: string | null } // date: 판매완료일 또는 등록일 (YYYY-MM-DD)

const MODEL_TEXT = () => process.env.GEMINI_MODEL_TEXT || "gemini-3.5-flash";
/** 할당량 초과(429)·붐빔(503)이면 기다리지 않고 바로 다음 모델로 (12-04: 검수·번역·검색 3개가 동시에 몰리면 429가 자주 남) */
const textModels = () => [MODEL_TEXT(), ...(process.env.GEMINI_MODEL_FALLBACKS || "gemini-3.7-flash").split(",").map((s: string) => s.trim()).filter(Boolean)]
  .filter((m, i, a) => a.indexOf(m) === i && !/3\.6/.test(m)); // 3.6은 이 프로젝트에서 404
async function genText(req: { contents: any; config: any }, label: string): Promise<any> {
  let last: unknown;
  for (const model of textModels()) {
    try { return await gemini().models.generateContent({ model, ...req }); }
    catch (e) {
      last = e;
      if (!isRetryable(e) && !/\b404\b|NOT_FOUND/.test(String((e as any)?.message))) throw e;
      console.warn(`[web] ${label} ${model} 실패(${String((e as any)?.message ?? e).match(/\b(429|503|500|404)\b/)?.[1] ?? "?"}) → 다음 모델`);
    }
  }
  throw last;
}
// (12-04) EXTRACT_MS 삭제: 정리는 코드로 즉시 끝나고, AI 정리는 남은 시간이 4초 넘을 때만

const withTimeout = <T>(p: Promise<T>, ms: number, label: string) =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`TIMEOUT ${label} ${ms}ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });

export interface Queries { ko: string; en: string; ja: string }

/** ⓪ 검색어 번역 (12-04): 한글로만 찾으면 결과가 적어서 한·영·일 세 가지로 찾는다. 검색 없이 1~2초 */
const TYPE_HINT: Record<string, string> = { top: "상의", bottom: "하의", outer: "아우터", shoes: "신발", bag: "가방" };

export async function translateQuery(base: string, ms = 6000, type?: string): Promise<Queries> {
  const fallback = { ko: base, en: base, ja: base };
  const prompt = `중고 의류 검색어를 한국어, 영어, 일본어로 바꾼다. 각 나라 중고 시장 판매글 제목에서 실제로 쓰는 표기로 쓴다.
- 브랜드: 예) Issey Miyake → 이세이 미야케 / Issey Miyake / イッセイミヤケ, Levi's → 리바이스 / Levi's / リーバイス
- 모델 번호·품번(501, ML-P01 등)은 그대로 둔다
- 색 이름은 빼고(판매글 제목에 색을 잘 안 씀), 대신 품목명을 하나 넣는다: 예) 청바지 / jeans / ジーンズ, 후드티 / hoodie / パーカー. 검색어에 이미 품목이 드러나 있으면 넣지 않는다
- 설명·따옴표 없이 검색어만
${type && TYPE_HINT[type] ? `옷 종류: ${TYPE_HINT[type]}\n` : ""}검색어: ${base}`;
  const call = (thinking: boolean) => withTimeout(genText({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      responseMimeType: "application/json", temperature: 0, seed: 42,
      responseSchema: { type: "OBJECT", properties: { ko: { type: "STRING" }, en: { type: "STRING" }, ja: { type: "STRING" } }, required: ["ko", "en", "ja"] },
      ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
    } as any,
  }, "번역"), ms, "번역");
  try {
    let res: any;
    try { res = await call(true); } catch (e) { if (/thinking/i.test(String((e as any)?.message ?? e))) res = await call(false); else throw e; }
    const j = JSON.parse(res.text ?? "{}");
    const pick = (x: unknown) => (typeof x === "string" && x.trim() ? x.replace(/"/g, "").trim().slice(0, 60) : "");
    return { ko: pick(j.ko) || base, en: pick(j.en) || base, ja: pick(j.ja) || base };
  } catch (e) {
    console.warn(`[web] 번역 실패 → 원래 검색어로: ${String((e as any)?.message ?? e).slice(0, 100)}`);
    return fallback;
  }
}

type Lang = "ko" | "en" | "ja";
const KO_DOUBLE_WAIT_MS = Number(process.env.WEB_KO_DOUBLE_WAIT_MS ?? 10000); // 한국어는 두 번째 결과를 10초까지 (12-04: 4건 vs 8건으로 적정가가 갈린 사례)
const DOUBLE_WAIT_MS = Number(process.env.WEB_DOUBLE_WAIT_MS ?? 5000); // 두 번 보낸 검색 중 늦은 쪽을 기다리는 시간 (12-04)
const SEARCH_HEDGE_MS = Number(process.env.WEB_SEARCH_HEDGE_MS ?? 10000); // 검색이 이 시간 안에 안 끝나면 예비 검색 (12-04)
const EXCLUDED = /poshmark|포시마크|포쉬마크|ポッシュマーク|2nd\s*street|セカンドストリート|세컨드\s*스트리트/i; // 시세에서 빼는 사이트 (12-04: 한글로 적혀도 걸러지게 · 2nd STREET는 한국에서 접속이 안 돼서 제외)
// 12-04: 세 언어를 한 요청에 몰면 검색이 47초+ 걸려 시간 초과 → 언어별로 따로, 동시에 보낸다 (가장 느린 하나만큼만 걸림)
// 12-04: 사이트를 지정해 검색 (블로그·쇼핑몰이 섞여 출처 확인에서 버려지는 걸 줄인다)
const SITES: Record<Lang, string[]> = {
  ko: ["bunjang.co.kr", "fruitsfamily.com", "daangn.com", "hellomarket.com"], // 12-04: 크림 → 헬로마켓 (적정가는 국내 중고 기준)
  en: ["ebay.com", "grailed.com", "depop.com"], // 12-04: Poshmark 제외 (가격이 부정확한 경우가 많음)
  ja: ["jp.mercari.com", "fril.jp", "auctions.yahoo.co.jp"],
};
const LANG: Record<Lang, { suffix: string; sites: string; example: string }> = {
  ko: { suffix: "중고", sites: "번개장터, 후루츠패밀리, 당근, 헬로마켓, 국내 중고·빈티지 쇼핑몰", example: "번개장터 | 85,000원 | 판매중 | - | 리바이스 501 USA 32" },
  en: { suffix: "used", sites: "eBay, Grailed, Depop", example: "eBay | $65 | 판매완료 | 2026-11-02 | Levi's 501 USA 32x32" },
  ja: { suffix: "中古", sites: "メルカリ, ラクマ, ヤフオク", example: "メルカリ | 8,500円 | 판매중 | - | リーバイス 501 USA" },
};

/** ① 검색: 한 언어의 판매글을 글로 나열 */
async function searchStep(query: string, lang: Lang, ms: number, alt?: string, plain = false) {
  const L = LANG[lang];
  // plain(12-04): 사이트 지정 검색이 출처 0개로 끝났을 때 다시 찾는 용도 — 사이트를 지정하지 않는다
  const site = (q: string) => (plain ? `${q} ${L.suffix}` : `${q} (${SITES[lang].map((d) => `site:${d}`).join(" OR ")})`);
  // ② alt가 있으면 같은 사이트에서 다른 표기로 한 번 더 (예: 한국 사이트를 한글 표기 → 영문 모델명 순서로)
  const second = alt && alt !== query ? site(alt) : `${query} ${L.suffix}`;
  const prompt = `구글 검색으로 이 옷의 중고 판매글을 찾아라. 검색은 2번 이내로 한다:
① ${site(query)}
② 판매글이 4개 미만이면: ${second}
${L.sites} 같은 중고 거래 페이지의 판매글만 적는다 (블로그·뉴스·새상품 쇼핑몰은 뺀다).
설명 없이 판매글마다 정확히 이 형식으로 한 줄씩만 적는다 (가격은 페이지에 나온 통화 그대로):
플랫폼 | 가격 | 판매완료 또는 판매중 | 날짜(YYYY-MM-DD, 없으면 -) | 상품명
예: ${L.example}
검색 결과에서 본 것만 적고 기억으로 쓰지 않는다. 다른 모델이나 다른 품목은 빼고, 최대 8줄. 못 찾으면 "없음"이라고만 적는다.`;
  let thinking = process.env.WEB_THINKING_LEVEL ?? "minimal"; // 12-04: 검색 단계는 생각을 최소로 (low → minimal). 모델이 모르면 low → 없음 순서로
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const config: any = { tools: [{ googleSearch: {} }], temperature: 0, seed: 42 }; // 12-04: 무작위성 끄기 (같은 옷이면 같은 검색어·같은 판매글을 고르게)
      if (thinking && thinking !== "off") config.thinkingConfig = { thinkingLevel: thinking };
      const res: any = await withTimeout(genText({ contents: [{ role: "user", parts: [{ text: prompt }] }], config }, `검색 ${lang}`), ms, `검색 ${lang}`);
      const gm = res.candidates?.[0]?.groundingMetadata ?? {};
      // entry = 구글 검색 추천(Search Suggestions) HTML. 약관상 검색 결과와 함께 그대로 보여줘야 한다
      return { text: String(res.text ?? ""), chunks: (gm.groundingChunks ?? []) as GroundingChunk[], supports: (gm.groundingSupports ?? []) as GroundingSupport[], queries: (gm.webSearchQueries ?? []) as string[], entry: (gm.searchEntryPoint?.renderedContent ?? null) as string | null };
    } catch (e) {
      const msg = String((e as any)?.message ?? e);
      if (thinking !== "off" && /thinking/i.test(msg)) { thinking = thinking === "minimal" ? "low" : "off"; continue; } // 이 모델이 생각 설정을 모르면 한 단계씩 낮춰 다시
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
- title: 판매글 상품명 (없으면 null)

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
        date: { type: "STRING", nullable: true }, source: { type: "INTEGER", nullable: true }, title: { type: "STRING", nullable: true },
      },
      required: ["price", "type", "platform"],
    },
  };
  // 정리는 형식만 맞추는 일이라 생각을 짧게 (12-03: 기본값이면 9초 → low로 단축). 모델이 설정을 모르면 빼고 다시
  const call = (thinking: boolean) => withTimeout(genText({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0, seed: 42, ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) } as any,
  }, "정리"), ms, "정리");
  let res: any;
  try { res = await call(true); } catch (e) { if (/thinking/i.test(String((e as any)?.message ?? e))) res = await call(false); else throw e; }
  try { return JSON.parse(res.text ?? "[]") as any[]; } catch { return []; }
}

// 다 끝나지 않아도 계산을 시작하는 기준 [경과 ms, 최소 판매글 수, 끝난 언어 수] (12-04)
const DOMESTIC_ENOUGH = 3; // 국내 판매글이 이만큼이면 바로 계산 (12-04)
const KO_WAIT_MS = Number(process.env.WEB_KO_WAIT_MS ?? 28000); // 한국어 검색은 이 시간까지는 기다린다 (12-04)
// [경과 ms, 최소 판매글 수, 판매글을 찾은 언어 수] — 12-04: 22초 기준도 "두 언어 이상에서 판매글"로 (일본 4건만으로 끝냈다가 0.2초 뒤 온 영어 2건을 버린 사례)
const EARLY_TIERS: [number, number, number][] = [[16000, 5, 2], [22000, 3, 2]]; // 12-04: "24초·1건" 기준 삭제 — 1건으로 끝냈다가 1초 뒤 온 한국 판매글 3건을 버린 사례. 3건 미만이면 언어별 시간 제한(35초)까지 기다린다 // 12-04: 첫 기준 12→16초 (한국어 검색이 15초대에 끝나는 경우가 많아 국내 판매글을 놓치지 않게)

type WebResult = { items: WebPrice[]; median: number | null; sources: number; dropped: number; loose: boolean; entry: string | null; entryCount?: number; queries?: Queries; ebay?: EbayResult | null };

export async function webPrice(q: { brand: string; line: string; color?: string; type?: string; name?: string; era?: string; year?: string; queries?: Queries }, timeoutMs = Number(process.env.WEB_PRICE_TIMEOUT_MS ?? 20000)): Promise<WebResult | null> {
  // 판매자가 상품명을 적었으면 그걸 검색어 중심으로 (브랜드가 빠져 있으면 앞에 붙임)
  const named = q.name ? cleanName(q.name) : "";
  const withBrand = named && q.brand && !named.toLowerCase().includes(q.brand.toLowerCase().split(" ")[0]) ? `${q.brand} ${named}` : named;
  const base = withBrand || [q.brand, q.line].filter(Boolean).join(" "); // 12-04: 색은 뺀다 (판매글 제목에 색을 잘 안 씀 → 결과가 줄어듦)
  const t0 = Date.now();
  console.log(`[web] 시작 "${base}"`);
  /** 한 언어: 검색 → 코드로 읽기(형식 안 지켰으면 AI 정리) → 구글 출처 붙이기 */
  const one = async (query: string, lang: Lang, budget: number, alt?: string, hedge = true) => {
    const t = Date.now();
    // 12-04 속도: 같은 검색이 8초에 끝나기도, 30초 걸리기도 해서 '예비 검색'을 둔다 — 10초 안에 답이 없으면 같은 검색을 한 번 더 보내고 먼저 온 답을 쓴다
    const ms = Math.max(5000, budget - 3000);
    let firstDone = false; // 첫 검색이 이미 성공했으면 예비 검색을 보내지 않는다
    let s = !hedge ? await searchStep(query, lang, ms, alt) : await Promise.any([
      searchStep(query, lang, ms, alt).then((v) => { firstDone = true; return v; }),
      sleep(SEARCH_HEDGE_MS).then(() => {
        if (firstDone) throw new Error("예비 검색 불필요");
        console.log(`[web] ${lang} ${SEARCH_HEDGE_MS}ms 동안 답이 없어 예비 검색`);
        return searchStep(query, lang, Math.max(5000, ms - SEARCH_HEDGE_MS), alt);
      }),
    ]).catch((agg) => { throw (agg as any)?.errors?.[0] ?? agg; });
    // 12-04: 사이트 지정 검색이 출처 0개면(구글 검색을 못 가져온 경우) 사이트 지정 없이 한 번 더 — 시간이 12초 이상 남았을 때만
    const usedMs = Date.now() - t;
    if (s.chunks.length === 0 && budget - usedMs >= 12000) {
      console.log(`[web] ${lang} 출처 0개 (${usedMs}ms) → 사이트 지정 없이 다시 검색`);
      const s2 = await searchStep(query, lang, Math.max(5000, budget - usedMs - 3000), alt, true).catch(() => null);
      if (s2 && s2.chunks.length > 0) s = s2;
    }
    const t1 = Date.now();
    let raw = /^\s*없음\s*$/.test(s.text) || !s.text.trim() ? [] : parseListings(s.text, s.supports);
    let how = "코드";
    // AI 정리는 구글 출처가 있을 때만, 최대 6초 (12-04: 출처 0개면 어차피 '출처 미확인'이고, 429가 겹치면 18초까지 걸림)
    if (raw.length < 2 && s.chunks.length > 0 && s.text.trim() && !/^\s*없음\s*$/.test(s.text) && budget - (t1 - t) > 4000) { raw = await extractStep(s.text, s.chunks, Math.min(6000, budget - (t1 - t))).catch(() => raw); how = "AI"; }
    // 제외 사이트 (12-04: Poshmark — 사이트 지정 밖의 검색에서 섞여 들어와도 뺀다)
    // 플랫폼 이름 + 구글 출처의 제목·도메인으로 판단 (출처 링크는 vertexaisearch 중계 주소라 사이트 이름이 안 들어 있음)
    const srcText = (i: number | null | undefined) => (i != null ? `${s.chunks[i]?.web?.title ?? ""} ${s.chunks[i]?.web?.domain ?? ""} ${s.chunks[i]?.web?.uri ?? ""}` : "");
    raw = raw.filter((x) => !EXCLUDED.test(`${x.platform ?? ""} ${x.title ?? ""} ${srcText(x.source)}`));
    // 상품명으로 다른 모델·다른 브랜드 거르기
    const before = raw.length;
    const strict = raw.filter((x) => relevantTitle(x.title, keys, brands));
    // 12-04: 모델 번호로 걸렀더니 하나도 안 남으면 브랜드 기준으로 (ML-P01 같은 품번은 판매글 제목에 거의 안 써서 전부 빠졌던 사례)
    if (!strict.length && raw.length && keys.length) {
      raw = raw.filter((x) => relevantTitle(x.title, [], brands));
      if (raw.length) console.log(`[web] ${lang} 모델 번호(${keys.join(",")}) 일치 0건 → 브랜드 기준으로 ${raw.length}건 사용`);
    } else raw = strict;
    // 진단 (12-04): 출처는 찾았는데 가격을 하나도 못 읽었으면 답변 앞부분과 출처 제목을 남긴다
    if (s.chunks.length > 0 && raw.length === 0) {
      console.log(`[web] ${lang} 진단 · 출처 제목: ${s.chunks.slice(0, 5).map((c) => c.web?.title ?? "?").join(" / ")}`);
      console.log(`[web] ${lang} 진단 · 답변 앞부분: ${s.text.replace(/\s+/g, " ").slice(0, 300)}`);
    }
    const v = attachSources(raw, s.chunks);
    console.log(`[web] ① ${lang} "${query}"${alt && alt !== query ? ` (+ "${alt}")` : ""} 검색 ${t1 - t}ms · 출처 ${s.chunks.length}개 · 정리(${how}) ${Date.now() - t1}ms · 다른 모델 ${before - raw.length}건 제외 · 가격 ${v.items.length}/${raw.length}건${v.loose ? " (출처 미확인)" : ""}`);
    if (v.dropped > 0) {
      const w = v.why;
      console.log(`[web] ${lang} 빠진 ${v.dropped}건: 가격 없음·이상 ${w.noPrice} · 출처 사이트 불일치 ${w.noSite} · 중복 ${w.dup} · 가격대 벗어남 ${w.outlier}${w.noSite ? ` (출처: ${[...new Set(s.chunks.map((c) => c.web?.domain ?? c.web?.title ?? "?"))].slice(0, 5).join(", ")} / 플랫폼: ${[...new Set(raw.map((x) => x.platform))].slice(0, 5).join(", ")})` : ""}`);
    }
    return { ...v, sources: s.chunks.length, entry: s.entry, nEntries: s.entry ? 1 : 0 };
  };
  /** 세 언어 동시에. 하나가 시간 초과·실패해도 나머지 결과는 쓴다 */
  const all = async (qs: Queries, budget: number): Promise<WebResult | null> => {
    const langs: Lang[] = ["ko", "en", "ja"]; // 번역이 실패해 검색어가 같아도 언어별로 찾는 사이트가 달라서 셋 다
    // 언어마다 그 나라 표기로 그 나라 사이트를 찾는다 (12-04 11:03 실행 기준: 일본어 표기로 일본 사이트를 찾았을 때 같은 제품이 정확히 나옴)
    // 한국 사이트는 한글 표기로 찾고, 모자라면 영문 모델명으로 한 번 더
    // 12-04: 한국어 두 번째 검색어는 영문 모델명 대신 짧은 한글 표기 ("슈프림 핀업 치노 팬츠" → "슈프림 핀업 치노")
    const single = (l: Lang) => (l === "ko" ? one(qs.ko, l, budget, shortKo(qs.ko), false) : one(qs[l], l, budget, undefined, false));
    // 12-04 판매글 늘리기: 같은 검색을 두 번 동시에 보내 결과를 합친다 (검색 결과가 매번 달라서, 두 번 모으면 표본이 커지고 중앙값이 덜 흔들림)
    //   먼저 끝난 쪽 + 그 뒤 5초 안에 끝난 쪽까지 합친다. 두 번 보내므로 예비 검색(hedge)은 끈다
    const run = async (l: Lang) => {
      const got: Awaited<ReturnType<typeof one>>[] = [];
      const ps = [single(l), single(l)].map((p) => p.then((v) => { got.push(v); return v; }));
      await Promise.any(ps).catch(() => null);
      if (got.length < 2) await Promise.race([Promise.allSettled(ps), sleep(l === "ko" ? KO_DOUBLE_WAIT_MS : DOUBLE_WAIT_MS)]); // 한국어(적정가 기준)는 더 오래 기다린다
      if (!got.length) throw new Error("두 번 모두 실패");
      if (got.length === 1) return got[0];
      const seen = new Set<string>();
      const items = got.flatMap((r) => r.items).filter((x) => { const k = `${x.platform}|${x.price}|${x.url ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
      console.log(`[web] ${l} 두 번 합침: ${got.map((r) => r.items.length).join("+")}건 → 중복 빼고 ${items.length}건`);
      return { ...got[0], items, loose: got.every((r) => r.loose || !r.items.length) && items.length > 0, sources: got[0].sources + got[1].sources, dropped: got[0].dropped + got[1].dropped,
        entry: got.map((r) => r.entry).filter(Boolean).join("") || null, nEntries: got.reduce((n, r) => n + r.nEntries, 0) };
    };
    // 12-04 속도: 가장 느린 언어를 끝까지 기다리지 않는다. 12초가 지났고 두 언어 이상 끝나 판매글이 5건 이상이면 바로 계산
    //            (늦게 끝난 언어의 결과는 쓰지 않고 버린다 — 저장하지 않으므로 구글 약관과도 무관)
    type R = Awaited<ReturnType<typeof one>>;
    const res: (R | null | undefined)[] = langs.map(() => undefined); // undefined = 아직, null = 실패
    const tStart = Date.now();
    await new Promise<void>((resolve) => {
      let pending = langs.length;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let settled = false;
      const check = () => {
        if (settled) return;
        const done = res.filter((r) => r !== undefined);
        const n = done.reduce((k, r) => k + (r ? r.items.length : 0), 0);
        const el = Date.now() - tStart;
        // 단계별로 기준을 낮춘다 (12-04): 16초 5건(두 언어 이상) → 22초 3건. 그래도 모자라면 끝까지 기다린다 (3건 미만이면 어차피 적정가를 내지 않음)
        // 12-04: 한국어(국내 판매글)는 28초까지 기다린다 — 22초에 끊었다가 0.5초 뒤 온 한국 판매글을 버린 사례
        const koWaiting = res[langs.indexOf("ko")] === undefined && el < KO_WAIT_MS;
        const withItems = done.filter((r) => r && r.items.length > 0).length; // 판매글을 실제로 찾은 언어 수
        // 12-04: 적정가는 국내 기준이라, 한국어 검색에서 국내 판매글이 3건 이상 나오면 해외 검색을 기다리지 않는다 (해외는 그래프·살 때 참고용)
        const koRes = res[langs.indexOf("ko")];
        const domesticEnough = !!koRes && koRes.items.filter((x) => isDomestic(x.platform)).length >= DOMESTIC_ENOUGH;
        const enough = domesticEnough || !koWaiting && EARLY_TIERS.some(([ms, items, langsFound]) => el >= ms && n >= items && withItems >= langsFound);
        if (pending === 0 || enough) {
          settled = true;
          timers.forEach(clearTimeout);
          if (pending > 0) console.log(`[web] ${langs.filter((_, i) => res[i] === undefined).join("·")} 기다리지 않고 진행 (${Date.now() - tStart}ms · 판매글 ${n}건 확보)`);
          resolve();
        }
      };
      langs.forEach((l, i) => run(l)
        .then((v) => { res[i] = v; }, (e) => { res[i] = null; console.warn(`[web] ${l} 실패: ${String((e as any)?.message ?? e).slice(0, 100)}`); })
        .finally(() => { pending--; check(); }));
      for (const ms of [...EARLY_TIERS.map(([m]) => m), KO_WAIT_MS]) timers.push(setTimeout(check, ms + 5));
    });
    const ok = res.filter((r): r is R => !!r);
    if (!ok.length) return null;
    const seen = new Set<string>();
    let items = ok.flatMap((r) => r.items as WebPrice[]).filter((x) => !EXCLUDED.test(`${x.platform} ${x.url ?? ""}`)).filter((x) => { const k = `${x.platform}|${x.price}|${x.url ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
    if (items.length >= 4) { // 언어별 결과를 합친 뒤 다시 한 번 이상치 제거
      const m = [...items].map((x) => x.price).sort((a, b) => a - b)[items.length >> 1];
      items = items.filter((x) => x.price >= m / 3 && x.price <= m * 3);
    }
    const entries = ok.map((r) => r.entry).filter(Boolean) as string[];
    return {
      items, median: mid(items.map((x) => x.price)), sources: ok.reduce((n, r) => n + r.sources, 0),
      dropped: ok.reduce((n, r) => n + r.dropped, 0), loose: items.length > 0 && ok.every((r) => r.loose || !r.items.length),
      entry: entries.length ? entries.join("") : null, entryCount: ok.reduce((n, r) => n + (r.nEntries ?? 0), 0),
    };
  };
  // ⓪ 번역 → 구글 검색(한·영·일 동시)과 eBay(영문)를 동시에
  // 검수 단계에서 받은 한·영·일 검색어가 있으면 번역 호출을 건너뛴다 (12-04: 번역이 429·시간 초과로 자주 실패, 2~6초 절약)
  // 일본어 검색어에 일본 글자(가나·한자)가 없거나 한국어 검색어에 한글이 없으면 검수 검색어를 믿지 않고 번역 (12-04: ja가 영어로 와서 일본 사이트 0건이던 사례)
  const okLang = (x: Queries) => /[\u3040-\u30ff\u4e00-\u9faf]/.test(x.ja) && /[가-힣]/.test(x.ko);
  const fromInspect = q.queries && q.queries.ko?.trim() && q.queries.en?.trim() && q.queries.ja?.trim() && okLang(q.queries) ? q.queries : null;
  if (q.queries && !fromInspect) console.log(`[web] 검수 검색어가 언어에 맞지 않아 번역 (ko="${q.queries.ko}" ja="${q.queries.ja}")`);
  const plain = fromInspect ?? (await translateQuery(base, 8000, q.type));
  // 관련성 판단 기준: 모델 번호(501 등), 없으면 브랜드(한·영·일 검색어의 첫 단어)
  const keys = named ? keyTokens(named) : keyTokens(q.line); // 12-04: 판매자가 적은(또는 리포트에서 고친) 상품명이 있으면 그 모델 번호만 본다 (AI가 잘못 읽은 번호로 거르지 않게)
  const brands = [q.brand, plain.ko, plain.en, plain.ja].map((x) => (x ?? "").split(/\s+/)[0]).filter(Boolean);
  const qs = withEra(plain, q.era, q.year); // 택으로 정한 연대(90s)를 언어별로 붙인다 (1999년 이후 옷은 안 붙임)
  console.log(`[web] ⓪ ${fromInspect ? "검수 검색어" : "번역"} ${Date.now() - t0}ms · ko="${qs.ko}" en="${qs.en}" ja="${qs.ja}"`);
  const ebayP = ebaySearch(qs.en, q.brand, 8000);
  const SEARCH_MS = Number(process.env.WEB_SEARCH_MS ?? 35000); // 언어 하나당 상한 (검색 약 32초 + 정리)
  const google = async (): Promise<WebResult | null> => {
    try {
      const first = await all(qs, Math.min(SEARCH_MS, timeoutMs - (Date.now() - t0)));
      // 0건이면 모델 코드·색을 뺀 넓은 검색어로 한 번 더 (남은 시간이 15초 이상일 때만)
      // 넓힌 검색어에는 연대를 빼고(연대 표기가 없는 판매글이 많음) 모델 코드·색도 뺀다
      const broad: Queries = { ko: broadenQuery(plain.ko) || plain.ko, en: broadenQuery(plain.en) || plain.en, ja: broadenQuery(plain.ja) || plain.ja };
      const changed = broad.ko !== qs.ko || broad.en !== qs.en || broad.ja !== qs.ja;
      const left = timeoutMs - (Date.now() - t0);
      if ((!first || first.items.length === 0) && changed && left >= 15000) {
        console.log(`[web] 결과 없음 → 넓혀서 다시 검색`);
        const second = await all(broad, Math.min(SEARCH_MS, left));
        return second?.items.length ? second : first ?? second;
      }
      return first;
    } catch (e) {
      console.warn(`[web] 실패 ${Date.now() - t0}ms: ${String((e as any)?.message ?? e).slice(0, 150)} → 웹 시세 없이 진행`);
      return null;
    }
  };
  const [g, ebay] = await Promise.all([google(), ebayP]);
  if (!g && !ebay) return null;
  // eBay는 약관상 다른 시세와 섞지 않는다: items(적정가 계산용)에는 넣지 않고 따로 붙여 보낸다
  return { ...(g ?? { items: [], median: null, sources: 0, dropped: 0, loose: false, entry: null }), queries: qs, ebay };
}
