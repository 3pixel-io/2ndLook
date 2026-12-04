// 연대 표기 정리: 모델이 준 연대를 "90s" "00s" "10s" 형식으로 맞추고, 근거가 없으면 비운다 (지어낸 연대를 카드에 쓰지 않기)
export interface Era { era: string; eraBasis: string; eraEstimated: boolean; year: string } // year: 택으로 확인된 생산 연도 "2014" (없으면 "")

/** 텍스트에서 정확한 생산 연도 (12-04: 카드·판매글에 "케어택 0114" 대신 "2014년")
 *  - 케어택 4자리 코드 월+연도: "케어택 0114" → 2014, "1097" → 1997
 *  - "97년 10월", "2014년 1월", "1994" */
export function exactYear(text: string | undefined): string {
  const t = (text ?? "").trim();
  if (!t) return "";
  const full = t.match(/(?<!\d)(19[5-9]\d|20[0-2]\d)(?!\d|\s*'?s|\s*년대)/);
  if (full) return full[1];
  const yy = t.match(/(?<!\d)(\d{2})\s*년(?!\s*대)/) ?? t.match(/(?<!\d)(?:0[1-9]|1[0-2])(\d{2})(?!\d)/);
  if (!yy) return "";
  const n = Number(yy[1]);
  return String(n >= 50 ? 1900 + n : 2000 + n);
}

export function normalizeEra(era: string | undefined, basis: string | undefined): Era {
  const b = (basis ?? "").trim();
  const e = (era ?? "").trim();
  if (!e || !b) return { era: "", eraBasis: "", eraEstimated: false, year: "" }; // 근거 없는 연대는 버린다
  let decade: number | null = null;
  const full = e.match(/(19|20)(\d)\d/);                 // 1994, 1990s, 1990년대
  const short = e.match(/(?<!\d)(\d)0\s*(?:s|'?s|년대)/i); // 90s, 90's, 00s, 90년대
  if (full) decade = Number(full[1] + full[2] + "0");
  else if (short) { const d = Number(short[1]); decade = d >= 5 ? 1900 + d * 10 : 2000 + d * 10; }
  if (decade == null || decade < 1950 || decade > 2029) return { era: "", eraBasis: "", eraEstimated: false, year: "" };
  const label = `${String(decade % 100).padStart(2, "0")}s`;
  const estimated = /^추정/.test(b);
  // 추정이 아니고 연도가 연대와 맞으면 정확한 연도도 (택 코드·연도 표기에서)
  const y = estimated ? "" : exactYear(b) || exactYear(e);
  const year = y && Math.floor(Number(y) / 10) * 10 === decade ? y : "";
  return { era: label, eraBasis: b.replace(/^추정\s*[:：]?\s*/, ""), eraEstimated: estimated, year };
}
