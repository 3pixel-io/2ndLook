// 오케스트레이션 (메인 에이전트 역할): 검수 → 등급 → 시세 → 가격 → 문구 → 점검
import { inspectPhotos, type PhotoInput } from "./gemini/inspect";
import { webPrice } from "./gemini/webPrice";
import { gradeRule } from "./tools/gradeRule";
import { priceLookup } from "./tools/priceLookup";
import { priceCalc } from "./tools/priceCalc";
import { disclosureText, negotiationPoints } from "./tools/texts";
import { loadTrades } from "./data/loadTrades";
import { CONFIDENCE } from "./config";
import type { FadeTag } from "./types";

export async function runInspection(photos: PhotoInput[], opts: { web?: boolean } = {}) {
  const t0 = Date.now();
  const [insp, trades] = await Promise.all([inspectPhotos(photos), loadTrades()]);
  const r = insp.result;
  if (r.item.type === "not_garment") return { ok: false as const, reason: "not_garment" };

  const fade = r.fadeTag === "none" ? null : (r.fadeTag as FadeTag);
  const grade = gradeRule(r.defects, r.unverified, fade);

  const real = priceLookup(trades, { brand: r.item.brand, line: r.item.line, color: r.item.color });

  // 같은 모델 실거래가 충분하면 웹 검색을 건너뛴다 (시간 절약). 브랜드 평균뿐이면 웹으로 보완
  const t1 = Date.now();
  const needWeb = opts.web !== false && (real.count < CONFIDENCE.HIGH_MIN_REAL || real.level === "brand" || !!real.lotMissed);
  const web = needWeb ? await webPrice({ brand: r.item.brand, line: r.item.line, color: r.item.color }) : null;
  const webMs = Date.now() - t1;
  console.log(`[inspect] 검수 ${insp.ms}ms (${insp.model}) · 웹 ${needWeb ? `${webMs}ms, ${web?.items?.length ?? 0}건` : "건너뜀"} · 실거래 ${real.count}건(${real.level})`);

  const useReal = real.median != null;
  const price = priceCalc({
    median: useReal ? real.median : web?.median ?? null,
    baseSource: useReal ? "real" : "ask",
    realCount: real.count,
    gradeRange: grade.range,
    category: real.category,
    webMedian: useReal ? web?.median ?? null : null,
    level: real.level,
    lotMissed: real.lotMissed,
  });

  // 점검: 규칙과 맞지 않는 부분은 warnings로
  const warnings = [...price.warnings];
  if (real.level === "brand") warnings.push("같은 모델 거래가 없어 같은 브랜드 거래로 계산했어요");
  if (real.lotMissed && real.level === "line") warnings.push("같은 LOT 거래가 없어 같은 기본 모델 거래로 계산했어요");
  if (r.item.confidence < 0.5) warnings.push("옷 식별이 불확실해요. 택 사진을 추가하면 정확해져요");

  return {
    ok: true as const,
    item: r.item,
    grade, fadeTag: fade,
    defects: r.defects, unverified: r.unverified, notes: r.notes, photoSuggestions: r.photoSuggestions,
    price,
    sources: {
      real: { level: real.level, count: real.count, median: real.median, colorMatched: real.colorMatched, samples: real.samples },
      web: web ? { median: web.median, items: web.items } : null,
    },
    texts: { disclosure: disclosureText(grade.value, r.defects, fade, r.unverified), negotiation: negotiationPoints(r.defects) },
    meta: { model: insp.model, inspectMs: insp.ms, webMs, totalMs: Date.now() - t0, tokens: insp.tokens },
    warnings,
  };
}
