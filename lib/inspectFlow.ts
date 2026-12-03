// 오케스트레이션 (메인 에이전트 역할): 검수 → 등급 → 시세 → 가격 → 문구 → 점검
import { inspectPhotos, type PhotoInput } from "./gemini/inspect";
import { webPrice } from "./gemini/webPrice";
import { gradeRule } from "./tools/gradeRule";
import { priceLookup, normalizeLine } from "./tools/priceLookup";
import { normalizeEra } from "./tools/era";
import { frontPhotoOf } from "./tools/frontPhoto";
import { priceCalc, type PriceInput } from "./tools/priceCalc";
import { disclosureText, negotiationPoints } from "./tools/texts";
import { loadTrades } from "./data/loadTrades";
import type { FadeTag } from "./types";

export async function runInspection(photos: PhotoInput[], opts: { web?: boolean; category?: string } = {}) {
  const t0 = Date.now();
  const category = opts.category && opts.category !== "auto" ? opts.category : undefined;
  const [insp, trades] = await Promise.all([inspectPhotos(photos, { category }), loadTrades()]);
  const r = insp.result;
  if (r.item.type === "not_garment") return { ok: false as const, reason: "not_garment" };
  if (category) r.item.type = category as typeof r.item.type; // 사용자가 고른 종류가 우선
  r.item.line = normalizeLine(r.item.brand, r.item.line);      // 일반 리바이스는 3자리(517), LVC만 5자리
  Object.assign(r.item, normalizeEra(r.item.era, r.item.eraBasis)); // 연대는 90s 형식, 근거 없으면 비움

  const fade = r.fadeTag === "none" ? null : (r.fadeTag as FadeTag);
  // 하자와 무관한 '미확인'(실측·택·소재 등)은 등급 범위를 넓히지 않게 걸러서 안내로만 돌린다
  const NOT_CONDITION = /사이즈|실측|치수|택|라벨|태그|소재|혼용|연도|년식|생산/;
  const infoOnly = r.unverified.filter((u) => NOT_CONDITION.test(u));
  r.unverified = r.unverified.filter((u) => !NOT_CONDITION.test(u));
  // 옷 종류에 없는 부위는 빼기 (예: 청바지의 '안감')
  const NOT_FOR_TYPE: Record<string, RegExp> = { bottom: /안감|겨드랑|목/, top: /가랑이|크로치|밑창/, shoes: /안감|가랑이|겨드랑/ };
  const bad = NOT_FOR_TYPE[r.item.type];
  if (bad) r.unverified = r.unverified.filter((u) => !bad.test(u));
  // 미확인 부위는 사진 추가 제안으로도 안내 (A안: 등급은 범위로, 사진 추가 또는 체크리스트로 확정)
  for (const u of r.unverified) r.photoSuggestions = [...(r.photoSuggestions ?? []), `${u} 사진을 추가하거나 체크리스트로 확인하면 등급이 확정돼요`];
  if (infoOnly.length) r.photoSuggestions = [...(r.photoSuggestions ?? []), ...infoOnly.map((u) => `${u} 사진을 추가하면 판매글이 더 정확해져요`)];
  const grade = gradeRule(r.defects, r.unverified, fade);

  const real = priceLookup(trades, { brand: r.item.brand, line: r.item.line, color: r.item.color });

  // 웹 시세는 항상 찾는다 (12-03 결정: 추세 차트·가격 교차 확인용)
  // - 실거래 중앙값이 있으면: 가격은 실거래로 바로 내고, 웹은 화면에서 /api/web-price로 따로 불러와 덧붙인다 (기다리지 않음)
  // - 실거래가 아예 없으면: 웹이 유일한 근거라 여기서 기다린다
  const needWeb = opts.web !== false;
  const deferWeb = needWeb && real.median != null;
  const t1 = Date.now();
  const web = needWeb && !deferWeb ? await webPrice({ brand: r.item.brand, line: r.item.line, color: r.item.color }) : null;
  const webMs = Date.now() - t1;
  console.log(`[inspect] 검수 ${insp.ms}ms (${insp.model}) · 웹 ${!needWeb ? "건너뜀" : deferWeb ? "나중에(화면에서)" : `${webMs}ms, ${web?.items?.length ?? 0}건`} · 실거래 ${real.count}건(${real.level})`);

  const useReal = real.median != null;
  const priceInput: PriceInput = {
    median: useReal ? real.median : web?.median ?? null,
    baseSource: useReal ? "real" : "ask",
    realCount: real.count,
    gradeRange: grade.range,
    category: real.category,
    webMedian: useReal ? web?.median ?? null : null,
    level: real.level,
    lotMissed: real.lotMissed,
    unverified: r.unverified,
  };
  const price = priceCalc(priceInput);

  // 점검: 규칙과 맞지 않는 부분은 warnings로
  const warnings = [...price.warnings];
  if (real.level === "brand") warnings.push("같은 모델 거래가 없어 같은 브랜드 거래로 계산했어요");
  if (real.lotMissed && real.level === "line") warnings.push("같은 LOT 거래가 없어 같은 기본 모델 거래로 계산했어요");
  if (r.item.confidence < 0.5) warnings.push("옷 식별이 불확실해요. 택 사진을 추가하면 정확해져요");
  if (!useReal && web && web.items.length > 0 && web.items.length < 3) warnings.push(`출처가 확인된 웹 시세가 ${web.items.length}건뿐이라 가격이 흔들릴 수 있어요`);

  return {
    ok: true as const,
    item: r.item,
    grade, fadeTag: fade,
    defects: r.defects, unverified: r.unverified, notes: r.notes, photoSuggestions: r.photoSuggestions,
    frontPhoto: frontPhotoOf(photos, r.frontPhoto, r.photoViews), // 카드에 쓸 정면 사진 번호 (1부터)
    price,
    sources: {
      real: { level: real.level, count: real.count, median: real.median, colorMatched: real.colorMatched, samples: real.samples },
      web: web ? { median: web.median, items: web.items, sources: web.sources, dropped: web.dropped, loose: web.loose } : null,
    },
    texts: { disclosure: disclosureText(grade.value, r.defects, fade, r.unverified), negotiation: negotiationPoints(r.defects) },
    // 웹 시세가 도착하면 /api/web-price가 이 입력으로 가격·게이지를 다시 계산한다
    webPending: deferWeb ? { brand: r.item.brand, line: r.item.line, color: r.item.color, priceInput } : null,
    priceInput, // 체크리스트 확정(/api/confirm) 때 다시 계산하는 입력
    meta: { model: insp.model, inspectMs: insp.ms, webMs, totalMs: Date.now() - t0, tokens: insp.tokens },
    warnings,
  };
}
