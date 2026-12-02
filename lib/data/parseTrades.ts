// 거래 장부 CSV(UTF-8 BOM) → Trade[]
import Papa from "papaparse";
import type { Trade } from "../types";

export function parseTrades(csvText: string): Trade[] {
  const { data } = Papa.parse<Record<string, string>>(csvText.replace(/^﻿/, ""), {
    header: true, skipEmptyLines: true,
  });
  return data
    .map((r) => ({
      date: (r["날짜"] ?? "").slice(0, 10),
      name: r["상품명"] ?? "",
      brand: r["브랜드"] ?? "",
      category: r["카테고리"] ?? "",
      era: r["연대"] || undefined,
      price: Number(r["판매가"]) || 0,
      status: r["상태"] ?? "",
      platform: r["플랫폼"] || undefined,
    }))
    .filter((t) => t.name);
}
