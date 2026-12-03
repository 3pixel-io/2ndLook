// 2ndLook 공통 타입 (docs/2ndLook_PRD.md 6.2, 7장 기준)

export type Severity = "Gentle" | "Moderate" | "Fair";
export type Grade = "S" | "A" | "B" | "C";
export type FadeTag = "Light Faded" | "Faded" | "Hard Faded";

export interface Defect {
  photo: number;          // 사진 번호 (1부터)
  area: string;           // 목·카라 / 소매 끝 / 밑단 / 겨드랑이 / 지퍼·단추 / 원단 전체
  kind: string;           // 얼룩 / 구멍 / 핀홀·담배빵 / 찢어짐 / 해짐 / 늘어짐 / 보풀 / 색 바램 / 기타
  severity: Severity;
  note?: string;
}

export interface GradeResult {
  value: Grade;           // 대표 등급
  range: Grade[];         // 미확인 부위가 있으면 [B, C]처럼 두 개
  capped: boolean;        // Hard Faded 때문에 B로 내려갔는지
  reason: string;         // 리포트용 한 줄 설명
}

export interface Trade {
  date: string;           // YYYY-MM-DD
  name: string;           // 상품명
  brand: string;
  category: string;       // 카테고리 (6종)
  era?: string;
  price: number;          // 판매가
  status: string;         // 판매완료 / 재고 / 개인소장
  platform?: string;
}

export interface LookupQuery {
  brand: string;
  line?: string;          // 예: "501", "B11 Carpenter"
  category?: string;
  color?: string;         // 예: "black", "네이비"
}

export type Confidence = "high" | "medium" | "low";
/** 가격 신뢰도 게이지 (1~5칸). 12-03 확정: ①근거 일치 0/1/2 ②실거래 수 0/0.5/1 ③등급 확정 0/1 ④웹 일치 0/1 → 합계 내림, 최소 1 */
export interface ConfidenceScore {
  score: 1 | 2 | 3 | 4 | 5;
  parts: { match: number; count: number; graded: number; webAgree: number };
  reasons: string[];   // 칸이 깎인 이유 (화면에 · 로 표시)
  hint: string | null; // 올리는 방법 (화면에 → 로 표시)
}

export interface LookupResult {
  level: "lot" | "line" | "brand" | "none";   // lot=같은 LOT(55501), line=같은 기본 모델(501), brand=브랜드 평균
  lotMissed?: boolean; // LOT(55501)을 찾았지만 같은 LOT 거래가 없어 기본 모델(501)로 계산함
  median: number | null;
  count: number;                       // 이상치 제거 후 건수
  removed: number;                     // 이상치로 뺀 건수
  colorMatched: boolean;
  category: string | null;             // 표본의 대표 카테고리
  samples: Pick<Trade, "date" | "name" | "price" | "platform">[]; // 최근 5건
}
