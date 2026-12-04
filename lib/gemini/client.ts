// 서버 전용. 브라우저 코드에서 import하지 말 것.
import { GoogleGenAI } from "@google/genai";

let ai: GoogleGenAI | null = null;
/**
 * 두 가지 방식 중 하나로 연결한다.
 * - Vertex AI (GCP 크레딧으로 결제): GOOGLE_GENAI_USE_VERTEXAI=true, GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_LOCATION=global
 *   API 키 없이 로그인 정보(로컬: gcloud auth application-default login / Cloud Run: 서비스 계정)로 인증
 * - AI Studio 키: GEMINI_API_KEY (무료 체험 크레딧 $300은 여기에 쓸 수 없음)
 */
export function gemini(): GoogleGenAI {
  if (ai) return ai;
  if (process.env.GOOGLE_GENAI_USE_VERTEXAI === "true") {
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    if (!project) throw new Error("GOOGLE_CLOUD_PROJECT가 없어요 (.env.local 확인)");
    ai = new GoogleGenAI({ vertexai: true, project, location: process.env.GOOGLE_CLOUD_LOCATION || "global" });
  } else {
    if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY가 없어요 (.env.local 확인)");
    ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return ai;
}

/** 첫 번째 모델이 붐비면(503) 다음 모델로 넘어간다 */
export const MODELS_INSPECT: string[] = [
  process.env.GEMINI_MODEL_INSPECT || "gemini-3.8-flash",
  ...(process.env.GEMINI_MODEL_FALLBACKS || "gemini-3.7-flash,gemini-3.6-flash").split(",").map((s) => s.trim()).filter(Boolean),
].filter((m, i, a) => a.indexOf(m) === i);

/** 503(붐빔)·429(할당량)·500·연결 끊김은 잠깐 기다렸다 다시 시도할 가치가 있음 */
export function isRetryable(e: unknown): boolean {
  const s = String((e as any)?.status ?? (e as any)?.code ?? "") + " " + String((e as any)?.message ?? e);
  // 12-04: 연결 끊김(fetch failed·ECONNRESET 등)도 잠깐 뒤 다시 시도할 가치가 있음
  return /\b(503|429|500|502|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network/i.test(s);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
