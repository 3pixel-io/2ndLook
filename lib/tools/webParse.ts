// 웹 시세 ② 정리를 AI 없이 코드로 (12-03 속도 개선: AI 정리 9~17초 → 거의 0초)
// 검색 단계가 "플랫폼 | 가격 | 판매완료/판매중 | 날짜 | 상품명" 한 줄씩 적게 하고, 여기서 줄마다 읽는다.
// 출처 번호는 구글이 준 groundingSupports(답변의 어느 문장이 어느 출처에서 왔는지)로 붙인다.
import type { Extracted } from "./webVerify";

export interface GroundingSupport { segment?: { text?: string }; groundingChunkIndices?: number[] }

export const USD = 1400, JPY100 = 900; // 환산: 1달러 = 1,400원, 100엔 = 900원

/** 한 줄에서 가격(원) 읽기: "85,000원", "₩85,000", "KRW 85,000", "8.5만원", "$45", "USD 45", "45달러", "¥3,000", "JPY 3000", "3000엔", "3,000円"
 *  12-04: 통화 기호가 숫자 앞에 오는 "USD 185.7"(번개장터 글로벌 사이트 표기)을 못 읽어 국내 판매글이 0건이 되던 문제 수정 */
export function priceOf(line: string): number | null {
  const s = line.replace(/\s+/g, " ");
  let m = s.match(/(\d+(?:\.\d+)?)\s*만\s*(\d[\d,]*)?\s*원/);
  if (m) return Math.round(Number(m[1]) * 10000 + (m[2] ? Number(m[2].replace(/,/g, "")) : 0));
  m = s.match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/) ?? s.match(/(?:₩|KRW)\s*(\d{1,3}(?:,\d{3})+|\d{4,})/i);
  if (m) return Number(m[1].replace(/,/g, ""));
  m = s.match(/(?:US\s*)?\$\s*(\d[\d,]*(?:\.\d+)?)/i) ?? s.match(/\bUSD\s*(\d[\d,]*(?:\.\d+)?)/i) ?? s.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:달러|USD)/i);
  if (m) return Math.round(Number(m[1].replace(/,/g, "")) * USD);
  m = s.match(/[¥￥]\s*(\d[\d,]*)/) ?? s.match(/\bJPY\s*(\d[\d,]*)/i) ?? s.match(/(\d[\d,]*)\s*(?:엔|円|JPY)/i);
  if (m) return Math.round((Number(m[1].replace(/,/g, "")) / 100) * JPY100);
  return null;
}

const dateOf = (line: string): string | null => {
  const m = line.match(/(20\d{2})[-./](\d{1,2})[-./](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
};

/** 검색 답변 → 판매글 목록 (출처 번호 포함) */
export function parseListings(text: string, supports: GroundingSupport[] = []): Extracted[] {
  const out: Extracted[] = [];
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, "").replace(/\*\*/g, "").trim();
    if (!line.includes("|") && !line.includes("/")) continue; // 형식을 안 지킨 설명 문장은 건너뜀
    const price = priceOf(line);
    if (price == null) continue;
    const platform = line.split(/\s*[|/]\s*/)[0].replace(/[[\]()]/g, "").trim().slice(0, 20);
    const type = /판매\s*완료|거래\s*완료|\bsold\b|낙찰|売り?切れ|落札|取引完了/i.test(line) ? "real" : "ask";
    // 이 줄과 겹치는 구글 출처 문장의 첫 출처 번호
    let source: number | null = null;
    for (const sp of supports) {
      const seg = (sp.segment?.text ?? "").replace(/\*\*/g, "").trim();
      if (seg.length < 6 || !sp.groundingChunkIndices?.length) continue;
      if (line.includes(seg.slice(0, 24)) || seg.includes(line.slice(0, 24))) { source = sp.groundingChunkIndices[0]; break; }
    }
    const cols = line.split(/\s*\|\s*/);
    const title = cols.length >= 5 ? cols.slice(4).join(" ").trim() || null : null; // 5번째 칸 = 상품명
    out.push({ price, type, platform, date: dateOf(line), source, title });
  }
  return out;
}
