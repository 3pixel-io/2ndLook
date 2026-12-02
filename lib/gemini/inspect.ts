// 호출 A: 사진 세트 → 식별 + 하자 목록 + 페이딩 태그 (구조화 출력)
import { Type } from "@google/genai";
import { gemini, MODELS_INSPECT, isRetryable, sleep } from "./client";
import { INSPECT_PROMPT } from "./prompt";
import { AREAS, FADE_TAGS, ITEM_TYPES, KINDS, InspectResultZ, type InspectResult } from "../schema";

export const MAX_PHOTOS = 10;

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    item: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: [...ITEM_TYPES] },
        brand: { type: Type.STRING }, line: { type: Type.STRING }, era: { type: Type.STRING },
        madeIn: { type: Type.STRING }, color: { type: Type.STRING }, size: { type: Type.STRING },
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
  },
  required: ["item", "defects", "fadeTag", "unverified"],
};

export interface PhotoInput { data: string; mimeType: string } // data = base64

export async function inspectPhotos(
  photos: PhotoInput[],
): Promise<{ result: InspectResult; ms: number; tokens?: number; model: string }> {
  if (photos.length === 0) throw new Error("사진이 없어요");
  const use = photos.slice(0, MAX_PHOTOS);
  const parts = [
    { text: INSPECT_PROMPT },
    ...use.flatMap((p, i) => [{ text: `사진 ${i + 1}` }, { inlineData: { data: p.data, mimeType: p.mimeType } }]),
  ];

  const t0 = Date.now();
  let lastErr: unknown;
  for (const model of MODELS_INSPECT) {
    // 모델마다: 붐빔(503)·할당량(429)이면 2초, 5초 기다렸다 최대 3번
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await gemini().models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: { responseMimeType: "application/json", responseSchema },
        });
        const parsed = InspectResultZ.parse(JSON.parse(res.text ?? ""));
        parsed.defects = parsed.defects.filter((d) => d.photo >= 1 && d.photo <= use.length); // 범위 밖 사진 번호 버림
        return { result: parsed, ms: Date.now() - t0, tokens: res.usageMetadata?.totalTokenCount, model };
      } catch (e) {
        lastErr = e;
        if (isRetryable(e)) { await sleep([2000, 5000, 0][attempt]); continue; } // 붐빔: 기다렸다 재시도
        if (e instanceof SyntaxError || (e as any)?.name === "ZodError") continue; // 형식 오류: 같은 모델로 재시도
        throw e;                                                                  // 키 오류 등: 바로 중단
      }
    }
    // 3번 다 실패하면 다음 모델로
  }
  throw new Error(`모든 모델이 응답하지 않았어요: ${String(lastErr)}`);
}
