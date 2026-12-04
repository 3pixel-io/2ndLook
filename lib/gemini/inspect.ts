// 호출 A: 사진 세트 → 식별 + 하자 목록 + 페이딩 태그 (구조화 출력)
import { Type } from "@google/genai";
import { gemini, MODELS_INSPECT, isRetryable, sleep } from "./client";
import { INSPECT_PROMPT } from "./prompt";
import { AREAS, FADE_TAGS, ITEM_TYPES, KINDS, InspectResultZ, type InspectResult } from "../schema";

export const MAX_PHOTOS = 10;
const CALL_TIMEOUT_MS = Number(process.env.GEMINI_CALL_TIMEOUT_MS ?? 40000); // 호출 1번 최대 대기
const TEMPERATURE = Number(process.env.GEMINI_TEMPERATURE ?? 0);            // 같은 사진 → 같은 결과에 가깝게
const TOTAL_BUDGET_MS = Number(process.env.GEMINI_TOTAL_BUDGET_MS ?? 75000); // 재시도 포함 전체 최대 대기
const HEDGE_MS = Number(process.env.INSPECT_HEDGE_MS ?? 8000); // 기본 모델이 이 시간 안에 답이 없으면 예비 모델도 같이 보낸다 (12-04)

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`TIMEOUT ${ms}ms`)), ms))]);
}

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    item: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: [...ITEM_TYPES] },
        brand: { type: Type.STRING }, line: { type: Type.STRING }, era: { type: Type.STRING }, eraBasis: { type: Type.STRING },
        madeIn: { type: Type.STRING }, madeDate: { type: Type.STRING }, color: { type: Type.STRING }, size: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
      },
      required: ["type", "brand", "line", "color", "confidence"],
    },
    defects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          photo: { type: Type.INTEGER },
          area: { type: Type.STRING, enum: [...AREAS] },
          kind: { type: Type.STRING, enum: [...KINDS] },
          severity: { type: Type.STRING, enum: ["Gentle", "Moderate", "Fair"] },
          note: { type: Type.STRING },
        },
        required: ["photo", "area", "kind", "severity", "note"],
      },
    },
    fadeTag: { type: Type.STRING, enum: [...FADE_TAGS] },
    unverified: { type: Type.ARRAY, items: { type: Type.STRING } },
    notes: { type: Type.ARRAY, items: { type: Type.STRING } },
    photoSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
    frontPhoto: { type: Type.INTEGER },
    nameConflict: { type: Type.STRING },
    highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
    brandNote: { type: Type.STRING },
    features: { type: Type.ARRAY, items: { type: Type.STRING } },
    searchQueries: { type: Type.OBJECT, properties: { ko: { type: Type.STRING }, en: { type: Type.STRING }, ja: { type: Type.STRING } }, required: ["ko", "en", "ja"] },
    photoViews: { type: Type.ARRAY, items: { type: Type.STRING, enum: ["전체앞", "전체뒤", "전체옆", "부분", "택"] } },
  },
  required: ["item", "defects", "fadeTag", "unverified", "frontPhoto", "photoViews"],
};

export interface PhotoInput { data: string; mimeType: string; slot?: string } // data = base64, slot = 사용자가 올린 가이드 칸

const TYPE_KO: Record<string, string> = { top: "상의", bottom: "하의(바지·청바지)", outer: "아우터", bag: "가방", shoes: "신발" };

export async function inspectPhotos(
  photos: PhotoInput[],
  opts: { category?: string; name?: string } = {},
): Promise<{ result: InspectResult; ms: number; tokens?: number; model: string }> {
  if (photos.length === 0) throw new Error("사진이 없어요");
  const use = photos.slice(0, MAX_PHOTOS);
  const chosen = opts.category && TYPE_KO[opts.category];
  const parts = [
    { text: INSPECT_PROMPT },
    ...(chosen ? [{ text: `사용자가 고른 옷 종류: ${chosen}. item.type은 "${opts.category}"로 적고, 그 종류의 확인 부위 기준을 따른다.` }] : []),
    // 판매자가 적은 상품명: 식별(brand·line·era)에 우선 반영하되, 택 사진과 다르면 nameConflict에 짧게 적는다. 하자·등급 판정에는 쓰지 않는다
    ...(opts.name ? [{ text: `판매자가 적은 상품명: "${opts.name}". 브랜드·모델·연식 식별에 우선 반영한다. 단 "급처·정품·희귀" 같은 홍보 문구는 무시한다. 택·라벨 사진에서 브랜드나 LOT가 이와 확실히 다르게 보이면 nameConflict에 "택에는 20517로 보여요"처럼 짧게 적고, 아니면 빈 문자열로 둔다. 하자와 등급은 상품명과 상관없이 사진만 보고 판정한다.` }] : []),
    ...use.flatMap((p, i) => [{ text: `사진 ${i + 1}${p.slot ? ` (사용자가 '${p.slot}' 칸에 올린 사진)` : ""}` }, { inlineData: { data: p.data, mimeType: p.mimeType } }]),
  ];

  const t0 = Date.now();
  let lastErr: unknown;
  // 생각 수준: INSPECT_THINKING_LEVEL(low 등)을 지정하면 빨라진다. 정확도가 떨어지는지 eval로 비교한 뒤 정한다. 모델이 모르면 빼고 다시
  let thinking = process.env.INSPECT_THINKING_LEVEL || "";
  // 한 모델로 한 번 호출 (재시도 없음). 429 때 '같은 모델 재시도'와 '다음 모델'을 동시에 보내는 데 쓴다
  const callOnce = async (model: string, delayMs = 0) => {
    if (delayMs) await sleep(delayMs);
    const ts = Date.now();
    const res = await withTimeout(gemini().models.generateContent({
      model, contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", responseSchema, temperature: TEMPERATURE, seed: 42, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) } as any,
    }), CALL_TIMEOUT_MS);
    const parsed = InspectResultZ.parse(JSON.parse(res.text ?? ""));
    parsed.defects = parsed.defects.filter((d) => d.photo >= 1 && d.photo <= use.length);
    console.log(`[inspect] ${model}${delayMs ? " (재시도)" : ""} 성공 ${Date.now() - ts}ms`);
    return { result: parsed, ms: Date.now() - t0, tokens: res.usageMetadata?.totalTokenCount, model };
  };
  // 12-04 속도: '예비 요청(hedging)' — 기본 모델(3.5)이 8초 안에 답이 없거나 실패하면 다음 모델(3.7)도 같이 보내고 먼저 온 답을 쓴다.
  //   429면 1초 뒤 기본 모델로 한 번 더. 둘 다 실패하면 아래 예전 방식(모델별 재시도)으로 넘어간다
  const [m0, m1] = MODELS_INSPECT;
  if (m0 && m1) {
    try {
      return await new Promise<Awaited<ReturnType<typeof callOnce>>>((resolve, reject) => {
        let left = 0, backupStarted = false, done = false;
        const errs: unknown[] = [];
        const run = (p: Promise<Awaited<ReturnType<typeof callOnce>>>) => {
          left++;
          p.then((v) => { if (!done) { done = true; clearTimeout(hedge); resolve(v); } },
            (e) => { errs.push(e); console.warn(`[inspect] 실패: ${String((e as any)?.message ?? e).slice(0, 120)}`); if (--left === 0 && !done) { startBackup(); if (left === 0) reject(errs[0]); } });
        };
        const startBackup = () => { if (backupStarted || done) return; backupStarted = true; console.log(`[inspect] 예비 요청 ${m1} 시작 (${Date.now() - t0}ms)`); run(callOnce(m1)); };
        const hedge = setTimeout(startBackup, HEDGE_MS);
        run(callOnce(m0).catch(async (e) => {
          startBackup(); // 실패하면 기다리지 않고 예비 요청부터
          if (isRetryable(e)) { await sleep(1000); return callOnce(m0, 0); } // 429·503: 1초 뒤 한 번 더
          throw e;
        }));
      });
    } catch (e) { lastErr = e; console.warn(`[inspect] 예비 요청까지 실패 → 모델별 재시도로`); }
  }
  for (const [mi, model] of MODELS_INSPECT.entries()) {
    // 모델마다: 붐빔(503)·할당량(429)이면 2초, 5초 기다렸다 최대 3번. 응답이 40초 넘게 없으면 다음 모델로
    for (let attempt = 0; attempt < 3; attempt++) {
      if (Date.now() - t0 > TOTAL_BUDGET_MS) throw new Error(`모든 모델이 응답하지 않았어요 (${Math.round((Date.now() - t0) / 1000)}초 초과): ${String(lastErr)}`);
      const ts = Date.now();
      try {
        const res = await withTimeout(gemini().models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: { responseMimeType: "application/json", responseSchema, temperature: TEMPERATURE, seed: 42, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) } as any,
        }), CALL_TIMEOUT_MS);
        const parsed = InspectResultZ.parse(JSON.parse(res.text ?? ""));
        parsed.defects = parsed.defects.filter((d) => d.photo >= 1 && d.photo <= use.length); // 범위 밖 사진 번호 버림
        console.log(`[inspect] ${model} #${attempt + 1} 성공 ${Date.now() - ts}ms`);
        return { result: parsed, ms: Date.now() - t0, tokens: res.usageMetadata?.totalTokenCount, model };
      } catch (e) {
        lastErr = e;
        console.warn(`[inspect] ${model} #${attempt + 1} 실패 ${Date.now() - ts}ms: ${String((e as any)?.message ?? e).slice(0, 150)}`);
        if (thinking && /thinking/i.test(String((e as any)?.message))) { thinking = ""; continue; } // 생각 설정을 모르는 모델: 빼고 다시
        if (String((e as any)?.message).startsWith("TIMEOUT")) break;                // 너무 느림: 다음 모델로
        if (/\b404\b|NOT_FOUND/.test(String((e as any)?.message))) break;          // 이 프로젝트에서 못 쓰는 모델: 다음 모델로
        if (/\b429\b|RESOURCE_EXHAUSTED/.test(String((e as any)?.message))) {
          // 할당량 초과(12-04): 429는 잠깐 붐빈 경우가 많다. 1초 뒤 같은 모델 재시도와 다음 모델(3.7, 2배 느림)을 동시에 보내 먼저 성공한 쪽을 쓴다
          const next = MODELS_INSPECT[mi + 1];
          if (next && attempt === 0) {
            try { return await Promise.any([callOnce(model, 1000), callOnce(next)]); }
            catch (agg) { lastErr = (agg as any)?.errors?.[0] ?? agg; console.warn(`[inspect] 동시 재시도도 실패: ${String((lastErr as any)?.message ?? lastErr).slice(0, 120)}`); }
          }
          break; // 다음 모델로
        }
        if (isRetryable(e)) { await sleep([2000, 5000, 0][attempt]); continue; }   // 붐빔(503): 기다렸다 재시도
        if (e instanceof SyntaxError || (e as any)?.name === "ZodError") continue; // 형식 오류: 같은 모델로 재시도
        throw e;                                                                   // 키 오류 등: 바로 중단
      }
    }
    // 3번 다 실패하면 다음 모델로
  }
  throw new Error(`모든 모델이 응답하지 않았어요: ${String(lastErr)}`);
}
