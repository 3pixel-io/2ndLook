// 서버 전용. 브라우저 코드에서 import하지 말 것.
import { GoogleGenAI } from "@google/genai";

let ai: GoogleGenAI | null = null;
export function gemini(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없어요 (.env.local 확인)");
  ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return ai;
}

/** 첫 번째 모델이 붐비면(503) 다음 모델로 넘어간다 */
export const MODELS_INSPECT: string[] = [
  process.env.GEMINI_MODEL_INSPECT || "gemini-3.8-flash",
  ...(process.env.GEMINI_MODEL_FALLBACKS || "gemini-3.7-flash,gemini-3.6-flash").split(",").map((s) => s.trim()).filter(Boolean),
].filter((m, i, a) => a.indexOf(m) === i);

/** 503(붐빔)·429(할당량)·500은 잠깐 기다렸다 다시 시도할 가치가 있음 */
export function isRetryable(e: unknown): boolean {
  const s = String((e as any)?.status ?? (e as any)?.code ?? "") + " " + String((e as any)?.message ?? e);
  return /\b(503|429|500)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand/i.test(s);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
