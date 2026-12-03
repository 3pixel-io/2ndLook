// 연대 표기 정리: 모델이 준 연대를 "90s" "00s" "10s" 형식으로 맞추고, 근거가 없으면 비운다 (지어낸 연대를 카드에 쓰지 않기)
export interface Era { era: string; eraBasis: string; eraEstimated: boolean }

export function normalizeEra(era: string | undefined, basis: string | undefined): Era {
  const b = (basis ?? "").trim();
  const e = (era ?? "").trim();
  if (!e || !b) return { era: "", eraBasis: "", eraEstimated: false }; // 근거 없는 연대는 버린다
  let decade: number | null = null;
  const full = e.match(/(19|20)(\d)\d/);                 // 1994, 1990s, 1990년대
  const short = e.match(/(?<!\d)(\d)0\s*(?:s|'?s|년대)/i); // 90s, 90's, 00s, 90년대
  if (full) decade = Number(full[1] + full[2] + "0");
  else if (short) { const d = Number(short[1]); decade = d >= 5 ? 1900 + d * 10 : 2000 + d * 10; }
  if (decade == null || decade < 1950 || decade > 2029) return { era: "", eraBasis: "", eraEstimated: false };
  const label = `${String(decade % 100).padStart(2, "0")}s`;
  const estimated = /^추정/.test(b);
  return { era: label, eraBasis: b.replace(/^추정\s*[:：]?\s*/, ""), eraEstimated: estimated };
}
