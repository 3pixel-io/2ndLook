// 내 검수 기록 (12-04) — 이 브라우저(localStorage)에만 저장. 서버로 보내지 않는다
// 저장하는 것: 검수 결과(등급·하자·판매글 문구·카드 뒷면), 적정가 숫자, 다시 조회에 필요한 입력, 정면 사진 썸네일(작게)
// 저장하지 않는 것: 원본 사진, 웹 시세 목록·판매글 링크·구글 검색 위젯 (구글 검색 결과는 약관상 저장 금지)
const KEY = "2ndlook.history.v1";
const MAX = 30;

export interface HistoryRecord {
  id: string;
  savedAt: number;
  title: string;        // "Levi's 517"
  grade: string;        // "B" 또는 "B~C"
  price: string | null; // 화면에 보였던 적정가 요약 ("200,000원" / "18만~25만")
  thumb: string | null; // 정면 사진 썸네일 (data URL, 약 20KB)
  data: any;            // 리포트를 다시 그리는 데 필요한 결과 (웹 시세 목록 제외)
}

const read = (): HistoryRecord[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
};

const write = (list: HistoryRecord[]) => {
  // 저장 공간이 모자라면 오래된 기록부터 지우고 다시 시도
  for (let n = list.length; n >= 0; n--) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, n))); return; } catch { /* 다음: 하나 줄여서 */ }
  }
};

export const listHistory = (): HistoryRecord[] => read().sort((a, b) => b.savedAt - a.savedAt);

export function deleteHistory(id: string) { write(read().filter((r) => r.id !== id)); }

/** 리포트 데이터에서 저장할 것만 골라 넣는다 (같은 id면 덮어씀) */
export function saveHistory(id: string, d: any, thumb: string | null) {
  if (!d?.item) return;
  const won = (x: number) => `${Math.round(x).toLocaleString("ko-KR")}원`;
  const sell = d.price?.sell;
  const price = sell ? (sell.rangeOnly ? `${Math.round(sell.low / 10000)}만~${Math.round(sell.high / 10000)}만` : won(sell.value)) : null;
  const data = {
    ...d,
    original: undefined,
    sources: { ...(d.sources ?? {}), web: null }, // 웹 시세 목록·링크·구글 위젯은 저장하지 않음
    fromHistory: true,
  };
  const rec: HistoryRecord = {
    id, savedAt: Date.now(), title: `${d.item.brand ?? ""} ${d.item.line ?? ""}`.trim() || "검수 기록",
    grade: (d.grade?.range ?? [d.grade?.value]).join("~"), price, thumb, data,
  };
  write([rec, ...read().filter((r) => r.id !== id)].slice(0, MAX));
}

/** 사진 → 작은 JPEG 썸네일 (긴 변 240px) */
export async function makeThumb(url: string | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 240 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  } catch { return null; }
}
