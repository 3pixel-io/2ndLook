// 오케스트레이션 (메인 에이전트 역할): 검수 → 등급 → 시세 → 가격 → 문구 → 점검
import { inspectPhotos, type PhotoInput } from "./gemini/inspect";
import { gradeRule } from "./tools/gradeRule";
import { priceLookup, normalizeLine } from "./tools/priceLookup";
import { exactYear, normalizeEra } from "./tools/era";
import { frontPhotoOf } from "./tools/frontPhoto";
import { priceCalc, webPriceInput, type PriceInput } from "./tools/priceCalc";
import { disclosureText, introText, negotiationPoints } from "./tools/texts";
import { loadTrades } from "./data/loadTrades";
import type { FadeTag } from "./types";

export async function runInspection(photos: PhotoInput[], opts: { web?: boolean; category?: string; name?: string } = {}) {
  const t0 = Date.now();
  const category = opts.category && opts.category !== "auto" ? opts.category : undefined;
  const [insp, trades] = await Promise.all([inspectPhotos(photos, { category, name: opts.name }), loadTrades()]);
  const r = insp.result;
  if (r.item.type === "not_garment") return { ok: false as const, reason: "not_garment" };
  if (category) r.item.type = category as typeof r.item.type; // 사용자가 고른 종류가 우선
  r.item.line = normalizeLine(r.item.brand, r.item.line);      // 일반 리바이스는 3자리(517), LVC만 5자리
  Object.assign(r.item, normalizeEra(r.item.era, r.item.eraBasis)); // 연대는 90s 형식, 근거 없으면 비움
  const tagYear = exactYear(r.item.madeDate);                     // 택에 찍힌 생산 연월 → 연도만
  if (tagYear && !(r.item as any).year && (!r.item.era || r.item.era === `${tagYear.slice(2, 3)}0s`)) (r.item as any).year = tagYear;
  r.item.madeDate = (r.item as any).year ?? "";  // 판매글에도 "2014"처럼 숫자만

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

  // 12-03 결정: 팔 때·살 때 가격 모두 '웹 시세' 기준. 내 장부(실거래)는 가격 계산에 쓰지 않고 참고로만 보여준다
  // 웹 시세는 20~40초 걸려서 리포트를 먼저 보여주고, 화면이 /api/web-price로 따로 불러와 가격을 채운다
  const needWeb = opts.web !== false;
  const webMs = 0;
  console.log(`[inspect] 검수 ${insp.ms}ms (${insp.model}) · 웹 ${needWeb ? "나중에(화면에서)" : "건너뜀"} · 장부 참고 ${real.count}건(${real.level})`);

  // 웹 시세가 오기 전의 빈 입력 (가격 없음). 도착하면 webPriceInput으로 다시 만든다
  // 같은 모델(LOT·모델 번호) 실거래 3건 이상이면 기준점으로 (12-04 D안). 브랜드 평균은 참고만
  const ledger = (real.level === "lot" || real.level === "line") && real.median != null ? { count: real.count, median: real.median, level: real.level } : null;
  // 첫 화면은 웹 시세가 올 때까지 가격을 비워 둔다 (장부 가격 → 웹 반반 가격으로 바뀌어 보이면 오히려 흔들려 보임). 장부는 입력에 실어 두고 /api/web-price가 쓴다
  const priceInput: PriceInput = needWeb
    ? { ...webPriceInput([], { verified: false, gradeRange: grade.range, category: real.category, unverified: r.unverified }), ledger }
    : webPriceInput([], { verified: false, gradeRange: grade.range, category: real.category, unverified: r.unverified, ledger });
  const price = priceCalc(priceInput);

  // 점검: 규칙과 맞지 않는 부분은 warnings로 (가격 경고는 웹 시세가 도착한 뒤에 붙는다)
  const warnings: string[] = [];
  if (r.item.confidence < 0.5) warnings.push("옷 식별이 불확실해요. 택 사진을 추가하면 정확해져요");
  if (opts.name && r.nameConflict?.trim()) warnings.push(`적어 주신 상품명과 사진이 달라 보여요: ${r.nameConflict.trim()}`);
  const web = null as null | { median: number | null; items: unknown[]; sources: number; dropped: number; loose: boolean };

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
    intro: introText(r.item, r.highlights), // 판매글 소개(택 정보 + 매력). 체크리스트로 등급이 바뀌어도 그대로
    cardBack: { brandNote: r.brandNote.trim().slice(0, 60), features: r.features.map((f) => f.trim()).filter(Boolean).slice(0, 4) }, // 카드 뒷면 (12-04)
    // 웹 시세가 도착하면 /api/web-price가 이 입력으로 가격·게이지를 다시 계산한다
    webPending: needWeb ? { brand: r.item.brand, line: r.item.line, color: r.item.color, name: opts.name, era: r.item.era || undefined, year: (r.item as any).year || undefined, type: r.item.type, queries: r.searchQueries, priceInput } : null, // era: 검색어에 연대 반영
    priceInput, // 체크리스트 확정(/api/confirm) 때 다시 계산하는 입력
    meta: { model: insp.model, inspectMs: insp.ms, webMs, totalMs: Date.now() - t0, tokens: insp.tokens },
    warnings,
  };
}
