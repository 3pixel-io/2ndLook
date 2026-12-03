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
  [/ebay|이베이/i, "ebay"], [/무신사|musinsa/i, "musinsa"], [/중고나라|joonggonara/i, "joonggonara"], [/메르카리|mercari/i, "mercari"],
  [/grailed|그레일드/i, "grailed"], [/poshmark/i, "poshmark"], [/depop/i, "depop"], [/솔드아웃|soldout/i, "soldout"], [/헬로마켓|hellomarket/i, "hellomarket"], [/vinted/i, "vinted"],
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
