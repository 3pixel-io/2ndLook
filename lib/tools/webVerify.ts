// 웹 시세 검증 — Gemini가 적어 준 가격 중 '실제로 구글 검색에서 본 사이트'의 것만 남긴다
// 1) 검색 출처(groundingChunks)가 하나도 없으면 = 검색 없이 지어낸 답 → 전부 버림
// 2) 항목의 사이트(링크 주소 또는 플랫폼 이름)가 검색 출처 사이트 목록에 없으면 버림
// 3) 같은 링크·같은 가격 중복 제거
// 4) 4건 이상이면 중앙값의 1/3 미만, 3배 초과 가격은 다른 물건으로 보고 버림
export interface WebItem { price: number; type: "real" | "ask"; platform: string; url?: string; date?: string | null }
export interface GroundingChunk { web?: { uri?: string; title?: string; domain?: string } }

/** 플랫폼 한글 이름 → 사이트 키 */
const PLATFORM_KEY: [RegExp, string][] = [
  [/번개|bunjang/i, "bunjang"], [/후루츠|fruits/i, "fruitsfamily"], [/당근|daangn|karrot/i, "daangn"], [/크림|kream/i, "kream"],
  [/ebay|이베이/i, "ebay"], [/무신사|musinsa/i, "musinsa"], [/중고나라|joonggonara/i, "joonggonara"], [/메르카리|mercari|メルカリ/i, "mercari"],
  [/grailed|그레일드/i, "grailed"], [/poshmark/i, "poshmark"], [/depop/i, "depop"], [/솔드아웃|soldout/i, "soldout"], [/헬로마켓|hellomarket/i, "hellomarket"], [/vinted/i, "vinted"],
  [/ラクマ|라쿠마|rakuma|fril/i, "fril"], [/ヤフオク|야후옥션|yahoo/i, "yahoo"], [/2nd\s*street|セカンドストリート|세컨드\s*스트리트/i, "2ndstreet"],
];
const TWO_PART_SUFFIX = /^(co|or|ne|go|ac|com|net|org)$/;

/** 주소(또는 도메인 글자) → 사이트 키. m.bunjang.co.kr → bunjang, www.ebay.com → ebay */
export function siteKey(hostOrUrl: string | undefined): string | null {
  if (!hostOrUrl) return null;
  let host = hostOrUrl.trim().toLowerCase();
  try { if (/^https?:\/\//.test(host)) host = new URL(host).hostname; } catch { return null; }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null; // 도메인 모양이 아니면(페이지 제목 등) 무시
  if (host.endsWith("vertexaisearch.cloud.google.com")) return null; // 검색 중계 주소는 사이트 정보가 없음
  const parts = host.split(".").filter((p) => p !== "www" && p !== "m");
  if (parts.length < 2) return null;
  const n = parts.length;
  return n >= 3 && TWO_PART_SUFFIX.test(parts[n - 2]) && parts[n - 1].length === 2 ? parts[n - 3] : parts[n - 2];
}

export function platformKey(platform: string | undefined): string | null {
  return PLATFORM_KEY.find(([re]) => re.test(platform ?? ""))?.[1] ?? null;
}

/** 가격 항목의 사이트 키: 링크 주소 → 알려진 플랫폼 이름 → 영문 플랫폼 이름 그대로(vinted 등) */
export function itemKey(x: { url?: string; platform?: string }): string | null {
  const plain = (x.platform ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return siteKey(x.url) ?? platformKey(x.platform) ?? (plain.length >= 3 ? plain : null);
}

/** 검색 출처 사이트 키 목록 (domain → title → uri 순서로 읽음) */
export function groundedSites(chunks: GroundingChunk[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const c of chunks ?? []) {
    // 출처 제목이 도메인일 때도, "상품명 | 번개장터" 같은 페이지 제목일 때도 읽는다
    for (const k of [siteKey(c.web?.domain), siteKey(c.web?.title), siteKey(c.web?.uri), platformKey(c.web?.title)]) if (k) out.add(k);
  }
  return out;
}

/** searched: 검색을 실제로 했는지 (출처 목록이 비어도 검색어 기록이 있으면 true) */
export function verifyWebItems(items: WebItem[], chunks: GroundingChunk[] | undefined, searched = (chunks?.length ?? 0) > 0) {
  const sites = groundedSites(chunks);
  const grounded = searched || (chunks?.length ?? 0) > 0;
  const seen = new Set<string>();
  const uniq = items.filter((x) => { const d = `${x.url ?? ""}|${x.price}|${x.platform}`; if (seen.has(d)) return false; seen.add(d); return true; });
  // 1차: 검색에서 본 사이트의 가격만
  let kept = grounded ? uniq.filter((x) => { const k = itemKey(x); return k != null && sites.has(k); }) : [];
  // 2차(느슨): 출처 사이트를 하나도 못 맞췄으면(출처 목록이 안 오거나 중계 주소뿐) 알려진 중고 플랫폼 가격만 남기고 '출처 미확인'으로 표시
  let loose = false;
  if (kept.length === 0 && uniq.length > 0) {
    kept = uniq.filter((x) => platformKey(x.platform) != null || (siteKey(x.url) != null && PLATFORM_KEY.some(([, k]) => k === siteKey(x.url))));
    loose = kept.length > 0;
  }
  const sorted = kept.map((x) => x.price).sort((a, b) => a - b);
  if (sorted.length >= 4) {
    const mid = sorted[sorted.length >> 1];
    kept = kept.filter((x) => x.price >= mid / 3 && x.price <= mid * 3);
  }
  const unmatched = uniq.filter((x) => !kept.includes(x)).map((x) => itemKey(x) ?? x.platform);
  return { items: kept, sources: sites.size, grounded, loose, dropped: items.length - kept.length, siteList: [...sites], unmatched };
}

export function median(ps: number[]): number | null {
  const s = [...ps].sort((a, b) => a - b);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

// ---------- 2단계 방식(12-03): ① 검색 답변 → ② 정리 단계가 각 판매글에 '출처 번호'를 붙인다 ----------
export interface Extracted { price: number; type?: string; platform?: string; date?: string | null; source?: number | null; title?: string | null } // title: 판매글 상품명 (12-04 다른 모델 거르기용)

const okDate = (d: unknown) =>
  typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && Date.parse(d) <= Date.now() ? d : null;

const SOLD_MARK = /판매\s*완료|거래\s*완료|예약\s*중|\bsold\b|sold\s*out|売り?切れ|売却済|SOLD/i;

/** 정리 결과에 구글 출처 링크를 붙인다. 출처 번호가 맞는 것만 '확인됨', 하나도 없으면 알려진 플랫폼만 '출처 미확인'으로 남긴다 */
export function attachSources(list: Extracted[], chunks: GroundingChunk[]) {
  const valid = list.filter((x) => Number.isFinite(x.price) && x.price > 1000 && x.price < 10_000_000);
  const toItem = (x: Extracted, url?: string): WebItem => ({
    price: Math.round(x.price), type: x.type === "real" || SOLD_MARK.test(x.title ?? "") ? "real" : "ask",
    platform: (x.platform ?? "").trim() || "웹", url, date: okDate(x.date),
  });
  const hasSrc = (x: Extracted) => x.source != null && x.source >= 0 && x.source < chunks.length;
  // 12-04: 구글 출처 페이지 제목에 판매완료 표시가 있으면 AI가 '판매중'이라고 적었어도 판매완료로 (팔린 글이 '살 때 최저가' 링크로 걸리던 문제)
  const soldTitle = (i: number) => SOLD_MARK.test(chunks[i]?.web?.title ?? "");
  const sourced = valid.filter(hasSrc).map((x) => toItem(soldTitle(x.source!) ? { ...x, type: "real" } : x, chunks[x.source!].web?.uri)); // 링크는 모델이 쓴 주소가 아니라 구글이 준 출처 링크
  // 출처 번호는 못 붙였어도 그 플랫폼이 검색 출처 사이트에 있으면 가격 계산에는 넣는다 (링크는 걸지 않음: 다른 글로 이동하는 링크 방지)
  const sites = groundedSites(chunks);
  const siteOnly = valid.filter((x) => !hasSrc(x)).filter((x) => { const k = platformKey(x.platform) ?? itemKey({ platform: x.platform }); return k != null && sites.has(k); }).map((x) => toItem(x));
  let loose = false;
  let items = [...sourced, ...siteOnly];
  if (!items.length) {
    items = valid.filter((x) => platformKey(x.platform) != null).map((x) => toItem(x));
    loose = items.length > 0;
  }
  const kept = items.length;
  const seen = new Set<string>();
  items = items.filter((x) => { const k = `${x.platform}|${x.price}|${x.url ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const afterDup = items.length;
  if (items.length >= 4) {
    const mid = [...items].map((x) => x.price).sort((a, b) => a - b)[items.length >> 1];
    items = items.filter((x) => x.price >= mid / 3 && x.price <= mid * 3);
  }
  // 12-04 진단: 왜 빠졌는지 (가격 없음·이상 / 출처 사이트 불일치 / 중복 / 다른 가격대)
  const why = { noPrice: list.length - valid.length, noSite: valid.length - kept, dup: kept - afterDup, outlier: afterDup - items.length };
  return { items, loose, dropped: list.length - items.length, why };
}
