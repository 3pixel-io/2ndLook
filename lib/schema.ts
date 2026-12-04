// Gemini 검수 출력 형식 (zod로 한 번 더 검사)
import { z } from "zod";

export const AREAS = ["목·카라", "소매 끝", "밑단", "겨드랑이", "지퍼·단추", "주머니", "허리·벨트고리", "가랑이", "원단 전체", "기타"] as const;
export const KINDS = ["얼룩", "구멍", "핀홀·담배빵", "찢어짐", "해짐", "늘어짐", "보풀", "색 바램", "리페어", "결손", "기타"] as const;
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
    era: z.string().default(""),        // 생산 연대 "90s" 형식 (근거 없으면 빈 문자열)
    eraBasis: z.string().default(""),   // 연대 근거. 확실하지 않으면 "추정: ..."으로 시작
    madeIn: z.string().default(""),
    madeDate: z.string().default(""),                   // 택의 생산 연월 "97년 10월" (12-04 판매글용)
    color: z.string().default(""),     // black / navy / gray / red / green / moss / brown / tan / blue
    size: z.string().default(""),
    confidence: z.number().min(0).max(1).default(0.5),
  }),
  defects: z.array(DefectZ),
  fadeTag: z.enum(FADE_TAGS),
  unverified: z.array(z.string()).default([]),
  notes: z.array(z.string()).default([]),
  photoSuggestions: z.array(z.string()).default([]),
  frontPhoto: z.number().int().nullable().optional(), // 옷 전체 앞모습이 가장 잘 보이는 사진 번호 (1부터)
  highlights: z.array(z.string()).default([]),        // 판매글 매력 소개 2~3줄 (12-04)
  brandNote: z.string().default(""),                  // 카드 뒷면: 브랜드 한 줄 소개 (12-04)
  features: z.array(z.string()).default([]),          // 카드 뒷면: 옷의 특징 2~4개 (짧은 명사구, 12-04)
  searchQueries: z.object({ ko: z.string().default(""), en: z.string().default(""), ja: z.string().default("") }).optional(), // 웹 시세 검색어 (12-04: 번역 호출을 없애려고 검수에서 같이 받음)
  nameConflict: z.string().default(""),                 // 판매자 상품명과 택이 다를 때 한 줄
  photoViews: z.array(z.string()).default([]),        // 사진마다 무엇을 찍었는지: 전체앞 / 전체뒤 / 전체옆 / 부분 / 택
});

export type InspectResult = z.infer<typeof InspectResultZ>;
