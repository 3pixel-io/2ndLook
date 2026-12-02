// Gemini 검수 출력 형식 (zod로 한 번 더 검사)
import { z } from "zod";

export const AREAS = ["목·카라", "소매 끝", "밑단", "겨드랑이", "지퍼·단추", "원단 전체", "기타"] as const;
export const KINDS = ["얼룩", "구멍", "핀홀·담배빵", "찢어짐", "해짐", "늘어짐", "보풀", "색 바램", "리페어", "기타"] as const;
export const ITEM_TYPES = ["top", "bottom", "outer", "shoes", "bag", "other", "not_garment"] as const;
export const FADE_TAGS = ["none", "Light Faded", "Faded", "Hard Faded"] as const;

export const DefectZ = z.object({
  photo: z.number().int().min(1),
  area: z.enum(AREAS),
  kind: z.enum(KINDS),
  severity: z.enum(["Gentle", "Moderate", "Fair"]),
  note: z.string().default(""),
});

export const InspectResultZ = z.object({
  item: z.object({
    type: z.enum(ITEM_TYPES),
    brand: z.string().default(""),
    line: z.string().default(""),      // 모델 코드 우선 (501, B11 등)
    era: z.string().default(""),
    madeIn: z.string().default(""),
    color: z.string().default(""),     // black / navy / gray / red / green / moss / brown / tan / blue
    size: z.string().default(""),
    confidence: z.number().min(0).max(1).default(0.5),
  }),
  defects: z.array(DefectZ),
  fadeTag: z.enum(FADE_TAGS),
  unverified: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
  photoSuggestions: z.array(z.string()).default([]),
});

export type InspectResult = z.infer<typeof InspectResultZ>;
