// 거래 장부를 서버 시작 후 처음 한 번만 읽어 메모리에 보관
import { readFile } from "fs/promises";
import path from "path";
import { parseTrades } from "./parseTrades";
import type { Trade } from "../types";

let cache: Promise<Trade[]> | null = null;

export function loadTrades(): Promise<Trade[]> {
  cache ??= (async () => {
    // 로컬: data/trades.csv  /  배포(12-03): TRADES_CSV_PATH로 다른 위치 지정 가능
    const file = process.env.TRADES_CSV_PATH || path.join(process.cwd(), "data", "trades.csv");
    try {
      // 경로가 환경 변수라 빌드가 프로젝트 전체를 서버 파일로 끌어오지 않게 표시 (Turbopack 경고 해소)
      return parseTrades(await readFile(/*turbopackIgnore: true*/ file, "utf8"));
    } catch {
      console.warn(`[loadTrades] ${file}을 읽지 못했어요. 실거래 없이 진행합니다.`);
      return [];
    }
  })();
  return cache;
}
