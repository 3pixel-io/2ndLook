"use client";
// 화면 3: 검수 리포트 (Stitch "검수 리포트 (웹)" 구현) — 결론 → 근거 → 쓸 것 → 참고
// 넓은 화면은 Stitch 웹 배치, 좁은 화면은 한 칸으로 쌓인다.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle, AlertTriangle, Camera, Check, CheckCircle2, ChevronLeft, CircleDashed, ClipboardCheck, Copy,
  FileText, Loader2, Pencil, Plus, RefreshCw, ShieldCheck, RotateCcw, Share, Tag, TrendingUp, X,
} from "lucide-react";
import { Gauge, won } from "./ui";
import { ItemCard, CONDITION, spriteKindOf } from "./ItemCard";
import { CheckList } from "./CheckList";
import { GradeGuide } from "./GradeGuide";
import { buyList, lowestAsk } from "../lib/tools/lowestPrice";
import { isDomestic, isForeign } from "../lib/tools/priceCalc";
import { notableOrigin, stripYears } from "../lib/tools/texts";
import { addSnippet, insertAt, listSnippets, removeSnippet, SNIPPET_MAX_LEN } from "../lib/snippets";
import type { Mode, Photo } from "./UploadScreen";

const TYPE_KO: Record<string, string> = { top: "상의", bottom: "하의", outer: "아우터", bag: "가방", shoes: "신발", other: "기타" };
// 12-04: 반투명 유리 카드 → 불투명 흰 카드 (회색 바탕 위 가독성). 이름은 그대로 둔다
const GLASS = "bg-white border border-[#E5E8EB] rounded-md shadow-[0_1px_2px_rgba(25,31,40,0.04),0_4px_16px_rgba(25,31,40,0.04)]";


const SEV_CLS: Record<string, string> = {
  Gentle: "bg-grade-s-bg text-on-grade-s", Moderate: "bg-grade-b-bg text-on-grade-b", Fair: "bg-grade-c-bg text-on-grade-c",
};

/** 웹 시세로 그리는 가격 추세 (날짜가 확인된 웹 가격이 2건 이상일 때만, 지어낸 값 없음) */
function useTrend(samples: { date?: string | null; price: number; type?: string }[]) {
  return useMemo(() => {
    const from = new Date(); from.setFullYear(from.getFullYear() - 1); // 최근 1년
    const pts = samples
      .filter((s) => !!s.date)
      .map((s) => ({ t: new Date(s.date as string).getTime(), p: s.price, real: s.type === "real" }))
      .filter((x) => Number.isFinite(x.t) && x.t >= from.getTime())
      .sort((a, b) => a.t - b.t);
    if (pts.length < 2) return { pts, line: "", dots: [] as { x: number; y: number; real: boolean }[], delta: null as number | null };
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
    const ps = pts.map((x) => x.p), lo = Math.min(...ps), hi = Math.max(...ps);
    const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * 480;
    const y = (p: number) => (hi === lo ? 34 : 52 - ((p - lo) / (hi - lo)) * 36);
    const line = pts.map((q, i) => `${i ? "L" : "M"} ${x(q.t).toFixed(0)} ${y(q.p).toFixed(0)}`).join(" ");
    const dots = pts.map((q) => ({ x: x(q.t), y: y(q.p), real: q.real }));
    const delta = ((ps[ps.length - 1] - ps[0]) / ps[0]) * 100;
    return { pts, line, dots, delta };
  }, [samples]);
}

export function ReportScreen({ data, photos, mode, setMode, webLoading, onBack, onAddPhoto, adding, onRecheck, onRequery }: {
  data: any; photos: Photo[]; mode: Mode; setMode: (m: Mode) => void; webLoading: boolean;
  onBack: () => void; onAddPhoto: (file: File) => void; adding: boolean;
  onRecheck?: () => void; // 체크리스트 화면으로 다시 (부위 사진을 모두 올렸으면 없음)
  onRequery?: (name: string) => void; // 상품명을 고쳐 웹 시세만 다시 조회 (12-04)
}) {
  const { item, grade, price, defects, unverified, texts, sources, warnings, meta } = data;
  const score = price.score;
  const [copied, setCopied] = useState(false);
  const [nameDraft, setNameDraft] = useState<string>(data.webPending?.name || `${item.brand ?? ""} ${item.line ?? ""}`.trim()); // 다시 조회할 상품명
  const [shared, setShared] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [picked, setPicked] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sell = mode === "sell";
  const webItems = sources.web?.items ?? [];
  const trend = useTrend(webItems);
  // 살 때: 지금 살 수 있는 최저가 (판매 중 + 구글 출처 링크 있는 판매글만, lib/tools/lowestPrice.ts)
  const low = useMemo(() => lowestAsk(webItems, price.sell?.value), [webItems, price.sell?.value]);
  // 12-04: 시세 근거를 팔 때·살 때로 나눠 보여준다
  //  - 팔 때: 적정가 계산에 쓴 판매글 (국내 3건 이상이면 국내만, 아니면 전체 — 해외는 ×0.8 표시)
  //  - 살 때: 지금 살 수 있는 판매글 (판매 중 · 링크 있음 · 후루츠 제외), 싼 순서
  const domesticItems = useMemo(() => webItems.filter((w: any) => isDomestic(w.platform)), [webItems]);
  const sellBasis = domesticItems.length >= 3 ? domesticItems : webItems;
  const basisItems: any[] = sell ? sellBasis : buyList(webItems as any[]);
  const fFactor: number = data.priceInput?.web?.foreignFactor ?? 1; // 해외 배율 (국내 판매글이 있으면 국내 가격에 맞춘 값)
  const basisNote = sell
    ? (domesticItems.length >= 3 ? `국내 판매글 ${domesticItems.length}건으로 계산했어요 (해외 ${webItems.length - domesticItems.length}건은 그래프에만)` : (fFactor !== 1 ? `국내 판매글이 ${domesticItems.length}건뿐이라 해외 가격(×${fFactor}, 국내 가격 기준)도 같이 썼어요` : domesticItems.length ? `국내 판매글이 ${domesticItems.length}건뿐이라 해외 가격도 그대로 같이 썼어요` : "국내 판매글이 없어 해외 가격을 그대로 썼어요"))
    // 12-04: 구글 검색에 잡힌 시점 기준이라 이미 팔린 글이 섞인다 (사이트를 직접 열어 확인하지 않음 = 크롤링 안 함). 확정하지 않고 확인을 안내한다
    : "링크가 있는 판매글만, 싼 순서예요. 검색에 잡힌 시점 기준이라 이미 팔린 글이 있을 수 있어요. 링크에서 꼭 확인하세요";
  // 12-04: 계산 방식 설명(호가 10% 보정, 판매자 체크로 확정한 부위)은 경고 띠 대신 신뢰도 옆 느낌표에 숨긴다 (마우스를 올리거나 누르면 보임)
  // 12-04 v2: 가격·근거 설명은 전부 느낌표 안으로. 옷 식별 경고(택 사진 추가, 상품명과 사진이 다름)만 노란 띠로 남긴다
  const isNote = (w: string) => !/옷 식별이 불확실|상품명과 사진이 달라/.test(w);
  const notes: string[] = (warnings ?? []).filter(isNote);
  // 12-04 가격 카드 정리: 계산식·신뢰도 이유·살 때 주의문도 느낌표 안으로 (카드에는 가격과 할 일만)
  const tipNotes: string[] = [...new Set([
    ...(sell && price.sell?.formula ? [`계산: ${price.sell.formula}`] : []),
    ...(price.sell ? (score?.reasons ?? []) : []),
    ...notes,
    ...(!sell && low ? ["검색 시점 기준이라 이미 팔렸을 수 있어요. 판매글 상태는 세컨룩이 검수한 게 아니니 사진과 설명을 꼭 확인하세요"] : []),
  ])];
  // 12-04: 다시 조회 칸은 접어 두고, 시세를 못 찾았을 때만 처음부터 연다
  const [requeryOpen, setRequeryOpen] = useState(false);
  // 12-04: 느낌표 설명 — 휴대폰은 마우스 올리기가 없고 버튼을 눌러도 포커스가 안 잡히는 경우가 있어(아이폰) 눌러서 열고 닫는다. 바깥을 누르면 닫힘
  const [tipOpen, setTipOpen] = useState(false);
  const tipRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!tipOpen) return;
    const close = (e: PointerEvent) => { if (!tipRef.current?.contains(e.target as Node)) setTipOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [tipOpen]);
  const sizeLabel = String(item.size ?? "").replace(/사이즈$/, "").trim();
  // 웹 시세 분포 계산 (점 위치는 가격 순서대로, 겹치면 위아래로 비켜 놓음)
  const dist = useMemo(() => {
    const ps = webItems.map((w: any) => w.price).filter((x: number) => x > 0);
    if (!ps.length) return null;
    const ours = sell ? (price.sell?.rangeOnly ? undefined : price.sell?.value) : low?.best.price; // 범위만 보여줄 때는 '추천' 점을 찍지 않는다
    const all = [...ps, ...(ours ? [ours] : []), ...(sell && price.sell ? [price.sell.low, price.sell.high] : [])];
    const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(1, hi - lo);
    const X = (v: number) => 12 + ((v - lo) / span) * 456;
    const placed: number[] = [];
    type Dot = { x: number; dy: number; real: boolean };
    const dots: Dot[] = webItems.map((w: any) => {
      const x = X(w.price); const near = placed.filter((p) => Math.abs(p - x) < 12).length; placed.push(x);
      return { x, dy: near === 0 ? 0 : (near % 2 ? -1 : 1) * Math.ceil(near / 2) * 12, real: w.type === "real" };
    });
    // 12-04: 점 그래프 → 막대그래프. 가격대를 3~6칸으로 나눠 칸마다 판매완료·판매 중 건수를 쌓는다
    const nBins = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(ps.length))));
    const bw = span / nBins;
    const bins = Array.from({ length: nBins }, (_, i) => ({ from: lo + i * bw, to: lo + (i + 1) * bw, real: 0, ask: 0 }));
    for (const w of webItems as any[]) {
      if (!(w.price > 0)) continue;
      const i = Math.min(nBins - 1, Math.floor((w.price - lo) / Math.max(1, bw)));
      if (w.type === "real") bins[i].real++; else bins[i].ask++;
    }
    const maxCount = Math.max(1, ...bins.map((b) => b.real + b.ask));
    const sorted = [...ps].sort((a, b) => a - b), webMedian = sorted[sorted.length >> 1];
    const real = webItems.filter((w: any) => w.type === "real").length;
    const ratio = ours ? Math.round(((webMedian - ours) / ours) * 100) : 0;
    const what = sell ? "추천가" : "최저가";
    const summary = ours ? (ratio >= 0 ? `웹 중앙값이 ${what}보다 ${ratio}% 높아요` : `웹 중앙값이 ${what}보다 ${-ratio}% 낮아요`) : `판매완료 ${real}건`;
    return { lo, hi, dots, bins, maxCount, X, ours: ours ? X(ours) : null, band: sell && price.sell ? [X(price.sell.low), X(price.sell.high)] : null, webMedian, summary };
  }, [webItems, sell, price, low]);
  const accent = sell ? "text-chip-active" : "text-on-grade-c";
  // 판매글 = 하자 고지 + (문단 띄우고) 택 정보·매력 소개
  // 12-04: 소개 글에서 년도는 지운다 (예전 검수 기록에 남아 있던 년도도 함께)
  const listing = [texts.disclosure, data.intro ? stripYears(String(data.intro)) : ""].filter((x) => String(x ?? "").trim()).join("\n\n");
  // 12-04: 자동 문구를 그대로 주고, 판매자가 고치거나 더 써서 복사할 수 있게 한다
  //  - 아직 안 고쳤으면 자동 문구가 바뀔 때(체크리스트 확정 등) 같이 바뀐다. 고친 뒤에는 판매자 글을 지킨다
  const [draft, setDraft] = useState(listing);
  const [edited, setEdited] = useState(false);
  useEffect(() => { if (!edited) setDraft(listing); }, [listing, edited]);
  const draftRows = Math.max(6, draft.split("\n").length + 1);
  // 12-04 자주 쓰는 문구: 누르면 글 칸의 커서 자리(모르면 맨 끝)에 넣는다. 목록은 이 브라우저에만 저장
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const cursorRef = useRef<number | null>(null);
  const [snippets, setSnippets] = useState<string[]>([]);
  const [snippetDraft, setSnippetDraft] = useState("");
  const [snippetEdit, setSnippetEdit] = useState(false);
  useEffect(() => { setSnippets(listSnippets()); }, []);
  const putSnippet = (t: string) => {
    const r = insertAt(draft, t, cursorRef.current);
    setDraft(r.value); setEdited(true); cursorRef.current = r.cursor;
    requestAnimationFrame(() => { const el = draftRef.current; if (el) { el.focus(); el.setSelectionRange(r.cursor, r.cursor); } });
  };
  const saveSnippet = () => { if (snippetDraft.trim()) { setSnippets((l) => addSnippet(l, snippetDraft)); setSnippetDraft(""); } };

  const copy = async () => {
    try { await navigator.clipboard.writeText(draft); } catch { /* 무시 */ }
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };
  const share = async () => {
    // 공유에는 웹 시세에서 나온 가격·링크를 넣지 않는다 (구글 검색 결과는 질문한 사용자 화면에만: Google Cloud 서비스 약관 20(k))
    const text = `[2ndLook 검수] ${item.brand} ${item.line} · 등급 ${grade.range.join("~")}\n\n${draft}`;
    try {
      if (navigator.share) await navigator.share({ title: "2ndLook AI 컨디션 검수 리포트", text });
      else { await navigator.clipboard.writeText(text); setShared(true); setTimeout(() => setShared(false), 1800); }
    } catch { /* 취소 */ }
  };
  const closeSheet = () => { if (!adding) { setSheet(null); setPicked(null); } };

  return (
    <div className="min-h-screen flex flex-col">
      {/* 상단 바 */}
      <header className="w-full border-b border-[#E5E8EB] bg-white/95 backdrop-blur-lg sticky top-0 z-10">
        <div className="max-w-[1120px] mx-auto px-lg lg:px-2xl h-[64px] flex items-center justify-between">
          <div className="flex items-center gap-md">
            <button type="button" aria-label="뒤로 가기" onClick={onBack}
              className="w-[44px] h-[44px] rounded-full bg-white border border-[#E5E8EB] inline-flex items-center justify-center shadow-[0_1px_2px_rgba(25,31,40,0.06)] hover:bg-surface-muted transition-colors">
              <ChevronLeft className="w-5 h-5" aria-hidden />
            </button>
            {/* 12-04 제목: 방패 마크 + 영문 머리말로 '검수서' 느낌. '정품 인증'처럼 보이는 말은 쓰지 않는다 (상태 검수이지 진품 감정이 아님) */}
            <div className="flex items-center gap-sm min-w-0">
              <span className="w-9 h-9 rounded-[10px] bg-primary text-on-primary inline-flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_6px_rgba(25,31,40,0.25)]">
                <ShieldCheck className="w-5 h-5" aria-hidden />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] leading-[12px] font-bold tracking-[0.14em] text-on-surface-muted uppercase truncate">
                  2ndLook Inspection Report
                </span>
                <span className="text-title-md font-black tracking-[-0.02em] truncate">AI 컨디션 검수 리포트</span>
              </div>
            </div>
          </div>
          <button type="button" onClick={share}
            className="min-h-[44px] px-md py-sm rounded-[8px] bg-white border border-[#E5E8EB] inline-flex items-center gap-xs shadow-[0_1px_2px_rgba(25,31,40,0.06)] hover:bg-surface-muted transition-colors">
            <Share className="w-4 h-4 text-on-surface-variant" aria-hidden />
            <span className="text-label-md font-bold">{shared ? "복사됨" : "리포트 공유"}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1120px] mx-auto px-lg lg:px-2xl py-2xl flex flex-col gap-3xl">
        {/* 1. 결론 (왼쪽 아이템 카드 / 오른쪽 가격 + 근거) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg lg:gap-2xl items-start">
          <section className="lg:col-span-5 flex flex-col gap-md lg:sticky lg:top-[88px]">
            <h2 className="text-label-md font-bold text-on-surface-muted">결론</h2>
            <ItemCard
              photos={photos}
              frontPhoto={data.frontPhoto}
              title={`${item.brand} ${item.line}`.trim()}
              subtitle={[item.color, sizeLabel].filter(Boolean).join(" · ")}
              grade={grade}
              fadeTag={data.fadeTag}
              typeLabel={TYPE_KO[item.type] ?? item.type}
              kind={spriteKindOf(item.type, item.line)}
              back={{
                brand: item.brand,
                model: item.line,
                brandNote: data.cardBack?.brandNote,
                features: data.cardBack?.features,
                // 뒷면 기본 정보: 연도·생산국·색·사이즈 (있는 것만)
                facts: [
                  { k: "Year", v: item.year || item.era || "" },
                  { k: "Made in", v: notableOrigin(item.madeIn).replace(/^Made in\s*/, "") },
                  { k: "Color", v: item.color || "" },
                  { k: "Size", v: sizeLabel },
                ].filter((f) => f.v),
              }}
              stats={{
                condition: CONDITION[grade.value] ?? grade.value,
                // 연대는 근거가 있을 때만 (lib/tools/era.ts). 짐작이면 "추정 · 근거"로 표시
                // 택으로 연도가 확인되면 "2014"만, 아니면 연대(90s)와 근거
                year: item.year || item.era || "-",
                yearSub: item.year ? "택 확인" : item.era
                  ? `${item.eraEstimated ? "추정 · " : ""}${item.eraBasis}`
                  : item.line?.toUpperCase().includes("LVC") ? "LVC 복각" : [sizeLabel, notableOrigin(item.madeIn)].filter(Boolean).join(" · ") || "근거 없음",
              }}
            />
            {/* 12-04: 등급 기준과 카드 색 (접었다 펴기) */}
            <details className={`${GLASS} group px-md py-sm`}>
              <summary className="cursor-pointer select-none list-none min-h-[36px] inline-flex items-center gap-xs text-label-md font-bold text-on-surface-variant">
                <ChevronLeft className="w-3.5 h-3.5 -rotate-90 group-open:rotate-90 transition-transform" aria-hidden />등급 기준 보기
              </summary>
              <div className="pt-sm"><GradeGuide compact /></div>
            </details>
          </section>

          <div className="lg:col-span-7 flex flex-col gap-2xl">
            <section className="flex flex-col gap-md">
              <h2 className="text-label-md font-bold text-on-surface-muted lg:invisible">가격</h2>
              <article className={`${GLASS} p-lg flex flex-col gap-md`}>
                {/* 팔 때(파랑) / 살 때(빨강) — 가격 카드 맨 위 */}
                <div role="tablist" aria-label="가격 기준 선택" className="grid grid-cols-2 p-xs rounded-md bg-[#F2F4F6] gap-xs">
                  <button role="tab" aria-selected={sell} onClick={() => setMode("sell")}
                    className={`min-h-[44px] rounded-[8px] inline-flex items-center justify-center text-label-lg font-bold transition-colors ${sell ? "bg-chip-active text-white shadow-[0_2px_10px_rgba(43,76,201,0.28)]" : "text-on-info hover:bg-info-bg/60"}`}>팔 때</button>
                  <button role="tab" aria-selected={!sell} onClick={() => setMode("buy")}
                    className={`min-h-[44px] rounded-[8px] inline-flex items-center justify-center text-label-lg font-bold transition-colors ${!sell ? "bg-on-grade-c text-white shadow-[0_2px_10px_rgba(180,35,24,0.28)]" : "text-on-grade-c hover:bg-grade-c-bg/60"}`}>살 때</button>
                </div>

                <div className="flex items-start justify-between gap-md">
                  <div className="flex flex-col gap-xs">
                    <span className={`text-label-md font-bold ${accent}`}>{sell ? "적정 판매가" : "판매글 최저가"}</span>
                    {sell || !low
                      ? <p className={`text-[28px] leading-[34px] tracking-[-0.7px] font-bold tabular-nums ${accent}`}>{sell ? (price.sell?.rangeOnly ? `${won(price.sell.low).replace("원", "")}~${won(price.sell.high)}` : won(price.sell?.value)) : "-"}</p>
                      : <a href={low.best.url} target="_blank" rel="noreferrer" className={`text-[28px] leading-[34px] tracking-[-0.7px] font-bold tabular-nums ${accent} underline decoration-2 underline-offset-4`}>
                          {won(low.best.price)} <span className="text-title-md align-middle">{low.best.platform}</span>
                        </a>}
                    <p className="text-body-md font-bold text-on-surface-variant tabular-nums">
                      {sell ? (price.sell ? (price.sell.rangeOnly ? "판매글이 적어 범위로 보여드려요" : `${won(price.sell.low).replace("원", "")} ~ ${won(price.sell.high)}`) : webLoading ? "웹 시세를 찾는 중이에요 (보통 10초 안팎)" : "웹에서 시세를 찾지 못했어요")
                        : low ? [low.vsMedian != null && low.vsMedian < 0 ? `웹 중앙값 ${won(low.median)}보다 ${-low.vsMedian}% 싸요` : `웹 중앙값 ${won(low.median)}`, low.verdict ? `내 등급 적정가 기준 ${low.verdict}` : ""].filter(Boolean).join(" · ")
                        : webLoading ? "웹 시세를 찾는 중이에요" : "판매글을 찾지 못했어요"}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-sm shrink-0">
                    <div className="flex flex-col items-end gap-xs">
                      <span className="text-label-sm font-bold text-on-surface-muted inline-flex items-center gap-xs">
                        가격 신뢰도
                        {tipNotes.length > 0 && (
                          <span ref={tipRef} className="relative group inline-flex">
                            <button type="button" aria-label="계산 참고 보기" aria-expanded={tipOpen} onClick={() => setTipOpen((v) => !v)}
                              className={`w-8 h-8 -m-1.5 rounded-full inline-flex items-center justify-center hover:text-on-warning ${tipOpen ? "text-on-warning" : "text-on-surface-muted"}`}>
                              <AlertCircle className="w-4 h-4" aria-hidden />
                            </button>
                            <span role="tooltip" className={`${tipOpen ? "visible opacity-100" : "invisible opacity-0"} group-hover:visible group-hover:opacity-100 transition-opacity absolute right-0 top-full mt-xs z-20 w-[300px] max-w-[80vw] p-sm rounded-md bg-warning-bg text-on-warning text-label-sm font-bold shadow-lg flex flex-col gap-xs text-left`}>
                              {tipNotes.map((n) => <span key={n} className="tabular-nums">· {n}</span>)}
                            </span>
                          </span>
                        )}
                      </span>
                      <Gauge score={score?.score ?? 1} />
                    </div>
                    <div className="flex items-center gap-xs">
                      {webItems.some((w: any) => w.type === "real") && <span className="px-xs py-xs rounded-[8px] bg-grade-s-bg text-on-grade-s inline-flex items-center gap-xs text-label-sm font-bold"><CheckCircle2 className="w-3 h-3" aria-hidden />판매완료</span>}
                      {webItems.some((w: any) => w.type !== "real") && <span className="px-xs py-xs rounded-[8px] bg-source-ask-bg text-on-source-ask inline-flex items-center gap-xs text-label-sm font-bold"><Tag className="w-3 h-3" aria-hidden />호가</span>}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-xs pt-sm border-t border-outline-variant/50">
                  {/* 12-04: 상품명이 틀렸으면 고쳐서 시세만 다시 찾기 */}
                  {onRequery && data.webPending && !(requeryOpen || (!webLoading && webItems.length === 0)) && (
                    <button type="button" onClick={() => setRequeryOpen(true)}
                      className="self-start min-h-[34px] px-sm rounded-full bg-info-bg text-on-info border border-[#C9DBF3] text-label-sm font-bold inline-flex items-center gap-xs shadow-[0_1px_2px_rgba(31,95,173,0.10)] hover:bg-[#E2ECFA] transition-colors">
                      <Pencil className="w-3 h-3" aria-hidden />상품명이 다른가요? <span className="underline underline-offset-2">고쳐서 다시 조회</span>
                    </button>
                  )}
                  {onRequery && data.webPending && (requeryOpen || (!webLoading && webItems.length === 0)) && (
                    <form className="flex items-center gap-xs pt-xs" onSubmit={(e) => { e.preventDefault(); if (nameDraft.trim()) onRequery(nameDraft); }}>
                      <label className="sr-only" htmlFor="requery-name">상품명</label>
                      <input id="requery-name" value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} disabled={webLoading} maxLength={60}
                        placeholder="상품명이 틀렸다면 고쳐 쓰세요 (예: 슈프림 핀업 치노)"
                        className="flex-1 min-w-0 min-h-[40px] px-sm rounded-[8px] bg-white border border-[#E1E4E8] text-[16px] lg:text-body-sm font-bold" />
                      <button type="submit" disabled={webLoading || !nameDraft.trim()}
                        className="min-h-[40px] px-md rounded-[8px] bg-primary text-on-primary text-label-md font-bold inline-flex items-center gap-xs shrink-0 disabled:opacity-40">
                        {webLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <RefreshCw className="w-3.5 h-3.5" aria-hidden />}다시 조회
                      </button>
                      {/* 시세를 찾은 상태에서 열었을 때만 닫기 (못 찾았을 때는 늘 열어 둔다) */}
                      {webItems.length > 0 && (
                        <button type="button" aria-label="다시 조회 닫기" onClick={() => setRequeryOpen(false)} disabled={webLoading}
                          className="w-[40px] h-[40px] rounded-[8px] bg-white border border-[#E1E4E8] text-on-surface-variant inline-flex items-center justify-center shrink-0 hover:bg-surface-muted disabled:opacity-40">
                          <X className="w-4 h-4" aria-hidden />
                        </button>
                      )}
                    </form>
                  )}
                  {!sell && low && (<>
                    {low.next.length > 0 && <p className="text-label-sm font-bold text-on-surface-variant tabular-nums">· 다음으로 싼 판매글: {low.next.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer" className="underline mr-sm">{x.platform} {won(x.price)}</a>)}</p>}
                    {low.suspicious && <p className="text-label-sm font-bold text-on-grade-c">· 웹 중앙값의 절반도 안 돼요. 다른 모델이거나 상태가 크게 다를 수 있어요</p>}
                  </>)}
                  {score?.hint && <p className="text-label-sm font-bold text-on-info">→ {score.hint}</p>}
                  {!sell && texts.negotiation?.length > 0 && <p className="text-label-sm font-bold text-on-surface-variant">· 협상 포인트: {texts.negotiation.join(", ")}</p>}
                </div>

                {/* 웹 시세 그래프 (12-04 막대그래프): 막대 = 가격대별 판매글 수(판매완료·판매 중), 띠 = 세컨룩 범위, 세로선 = 세컨룩 추천가 */}
                <div className="pt-sm border-t border-outline-variant/50 flex flex-col gap-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-label-sm font-bold text-on-surface-muted inline-flex items-center gap-xs"><TrendingUp className="w-3.5 h-3.5" aria-hidden />가격대별 판매글 수</span>
                    {dist && <span className="text-label-sm font-bold text-on-surface-variant tabular-nums">웹 {webItems.length}건{sources.web?.sources != null ? (sources.web.loose ? " · 출처 일부 미확인" : " · 검색 출처 확인") : ""} · 중앙값 {won(dist.webMedian)}</span>}
                  </div>
                  <div className="w-full rounded-[8px] bg-[#F9FAFB] border border-[#E5E8EB] px-md py-sm min-h-[96px] flex items-center justify-center">
                    {dist ? (
                      <svg viewBox="0 0 480 132" className="w-full h-[132px] overflow-visible" role="img" aria-label="웹 시세 막대그래프">
                        {/* 가로 기준선 (건수 눈금) */}
                        {[0.5, 1].map((t) => <line key={t} x1="12" x2="468" y1={100 - t * 72} y2={100 - t * 72} stroke="#E3E6EC" strokeWidth="1" strokeDasharray="3 4" />)}
                        <text x="8" y="30" fontSize="10" fontWeight="700" fill="#8A909C" textAnchor="end">{dist.maxCount}</text>
                        {/* 세컨룩 범위 띠 */}
                        {dist.band && <rect x={dist.band[0]} y="24" width={Math.max(4, dist.band[1] - dist.band[0])} height="76" rx="6" fill="#191F28" fillOpacity="0.08" />}
                        {/* 막대: 아래 판매완료(초록) + 위 판매 중(보라) */}
                        {dist.bins.map((b: { from: number; to: number; real: number; ask: number }, i: number) => {
                          const slot = 456 / dist.bins.length, x = 12 + i * slot + 5, w = slot - 10;
                          const hr = (b.real / dist.maxCount) * 72, ha = (b.ask / dist.maxCount) * 72;
                          return (
                            <g key={i}>
                              {b.real > 0 && <rect x={x} y={100 - hr} width={w} height={hr} rx="4" fill="#0F6B4A" />}
                              {b.ask > 0 && <rect x={x} y={100 - hr - ha} width={w} height={ha} rx="4" fill="#6D28D9" fillOpacity="0.85" />}
                              {b.real + b.ask > 0 && <text x={x + w / 2} y={100 - hr - ha - 4} fontSize="11" fontWeight="700" fill="#3A404C" textAnchor="middle">{b.real + b.ask}</text>}
                              <text x={x + w / 2} y="116" fontSize="10" fontWeight="700" fill="#5B6270" textAnchor="middle">{Math.round(b.from / 10000)}~{Math.round(b.to / 10000)}만</text>
                            </g>
                          );
                        })}
                        <line x1="12" x2="468" y1="100" y2="100" stroke="#C9CED8" strokeWidth="1.5" />
                        {/* 세컨룩 추천가 / 최저가 세로선 */}
                        {dist.ours != null && (<>
                          <line x1={dist.ours} y1="18" x2={dist.ours} y2="100" stroke={sell ? "#2B4CC9" : "#B42318"} strokeWidth="2.5" strokeLinecap="round" />
                          <text x={dist.ours} y="12" textAnchor={dist.ours < 60 ? "start" : dist.ours > 420 ? "end" : "middle"} fontSize="12" fontWeight="700" fill={sell ? "#2B4CC9" : "#B42318"}>{sell ? "추천" : "최저가"} {won(sell ? price.sell?.value : low?.best.price)}</text>
                        </>)}
                        <text x="12" y="130" fontSize="10" fontWeight="700" fill="#8A909C">{won(dist.lo)}</text>
                        <text x="468" y="130" fontSize="10" fontWeight="700" fill="#8A909C" textAnchor="end">{won(dist.hi)}</text>
                      </svg>
                    ) : (
                      <span className="text-label-sm font-bold text-on-surface-variant text-center inline-flex items-center gap-xs">
                        {webLoading ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />웹 시세를 찾고 있어요… (보통 10초 안팎)</>) : "웹에서 찾은 가격이 없어요"}
                      </span>
                    )}
                  </div>
                  {dist && (
                    <div className="flex items-center gap-md flex-wrap text-label-sm font-bold text-on-surface-variant">
                      <span className="inline-flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-[3px] bg-on-grade-s" />판매완료</span>
                      <span className="inline-flex items-center gap-xs"><span className="w-2.5 h-2.5 rounded-[3px] bg-on-source-ask" />판매글(판매 여부 확인 필요)</span>
                      {sell && <span className="inline-flex items-center gap-xs"><span className="w-4 h-2.5 rounded-full bg-primary/25" />세컨룩 범위</span>}
                      <span className="ml-auto">{dist.summary}</span>
                    </div>
                  )}
                  {/* 날짜가 확인된 웹 가격이 2건 이상일 때만 추세도 보여준다 */}
                  {trend.line && (
                    <div className="flex flex-col gap-xs">
                      <span className="text-label-sm font-bold text-on-surface-muted">날짜 확인된 {trend.pts.length}건 추세 {trend.delta != null && <span className={trend.delta >= 0 ? "text-on-grade-s" : "text-on-grade-c"}>{trend.delta >= 0 ? "+" : ""}{trend.delta.toFixed(1)}%</span>}</span>
                      <svg viewBox="0 0 480 64" className="w-full h-[64px] overflow-visible" role="img" aria-label="웹 시세 추세">
                        <path d={trend.line} fill="none" stroke="#0F6B4A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        {trend.dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r="4" fill={d.real ? "#0F6B4A" : "#6D28D9"} stroke="#fff" strokeWidth="1.5" />)}
                      </svg>
                    </div>
                  )}
                </div>
              </article>

              {warnings.filter((w: string) => !isNote(w)).filter((w: string) => !score?.reasons.some((r: string) => w.includes(r.slice(0, 10)))).map((w: string) => (
                <p key={w} className="px-md py-sm rounded-md bg-warning-bg text-on-warning text-body-sm font-bold flex gap-sm items-start"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />{w}</p>
              ))}
            </section>

            {/* 2. 근거 (오른쪽 칸에서 가격 카드 바로 아래) */}
            <section className="flex flex-col gap-md">
              <div className="flex items-center justify-between gap-sm flex-wrap">
                <h2 className="text-label-md font-bold text-on-surface-muted">근거 · 부위별 상태 <span className="tabular-nums">({defects.length}건)</span></h2>
                <div className="flex items-center gap-xs flex-wrap">
                  <span className={`px-xs py-xs rounded-[8px] text-label-sm font-bold ${SEV_CLS.Gentle}`}>Gentle</span>
                  <span className={`px-xs py-xs rounded-[8px] text-label-sm font-bold ${SEV_CLS.Moderate}`}>Moderate</span>
                  <span className={`px-xs py-xs rounded-[8px] text-label-sm font-bold inline-flex items-center gap-xs ${SEV_CLS.Fair}`}><AlertCircle className="w-3 h-3" aria-hidden /> Fair</span>
                </div>
              </div>
              {defects.length === 0 ? (
                <article className={`${GLASS} p-md text-body-sm font-bold text-on-surface-variant`}>사진에서 찾은 하자가 없어요</article>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-sm items-stretch">
                  {defects.map((d: any, i: number) => {
                    const ph = d.photo > 0 ? photos[d.photo - 1] : undefined; // 0 = 체크리스트로 판매자가 직접 확인한 하자
                    return (
                      <article key={i} className={`${GLASS} h-full p-md flex items-center gap-sm`}>
                        <div className="w-12 h-12 shrink-0 rounded-[8px] overflow-hidden bg-surface-muted border border-[#E5E8EB] flex flex-col items-center justify-center">
                          {ph ? <img src={ph.url} alt={`사진 ${d.photo}`} className="w-full h-full object-cover" /> : d.photo === 0 ? <ClipboardCheck className="w-5 h-5 text-primary-ink" aria-label="직접 확인" /> : <span className="text-label-sm font-bold text-on-surface-variant">사진 {d.photo}</span>}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col gap-xs">
                          <div className="flex items-center justify-between gap-xs flex-wrap">
                            <h3 className="text-label-lg font-bold">{d.photo === 0 ? "직접 확인" : `사진 ${d.photo}`} · {d.area}</h3>
                            <span className={`px-xs py-xs rounded-[8px] text-label-sm font-bold shrink-0 ${SEV_CLS[d.severity] ?? SEV_CLS.Gentle}`}>{d.severity}</span>
                          </div>
                          <p className="text-body-sm font-bold text-on-surface-variant text-pretty">{d.note}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {data.checked ? (
                <CheckList parts={data.original?.unverified ?? unverified} range={grade.range} checked={data.checked} confirming={false}
                  onConfirm={() => {}} onReset={onRecheck} onPhoto={(u) => setSheet(u)} />
              ) : unverified.length > 0 && (
                <div className="flex items-center gap-md flex-wrap">
                  {unverified.map((u: string) => (
                    <button key={u} type="button" onClick={() => setSheet(u)}
                      className="min-h-[44px] px-md py-xs rounded-[8px] border border-dashed border-outline bg-white text-on-surface-variant inline-flex items-center gap-xs hover:border-primary hover:text-primary-ink shrink-0 transition-colors">
                      <CircleDashed className="w-4 h-4" aria-hidden /><span className="text-label-md font-bold">미확인 · {u}</span>
                    </button>
                  ))}
                  <button type="button" onClick={() => setSheet(unverified[0])}
                    className="flex-1 min-w-[240px] min-h-[44px] px-lg py-sm rounded-md bg-info-bg/85 backdrop-blur-sm text-on-info flex items-center gap-sm text-left">
                    <Camera className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="text-body-sm font-bold">{unverified.slice(0, 2).join(", ")} 사진을 추가하면 등급이 확정돼요</span>
                  </button>
                  {onRecheck && (
                    <button type="button" onClick={onRecheck}
                      className="min-h-[44px] px-md rounded-[8px] bg-primary text-on-primary text-label-md font-bold inline-flex items-center gap-xs shrink-0">
                      <ClipboardCheck className="w-4 h-4" aria-hidden />체크리스트로 확정
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* 3. 쓸 것 */}
        <section className="flex flex-col gap-md">
          <div className={`${GLASS} p-lg lg:p-xl flex flex-col gap-lg`}>
            <div className="flex items-center justify-between gap-md flex-wrap">
              <div className="flex items-center gap-sm">
                <div className="w-9 h-9 rounded-[8px] bg-primary-soft text-primary-ink flex items-center justify-center shrink-0"><FileText className="w-4 h-4" aria-hidden /></div>
                <span className="text-title-md font-bold">AI 판매글</span>
                <span className="px-xs py-xs rounded-[8px] bg-primary-soft text-primary-ink text-label-sm font-bold">수정 가능</span>
              </div>
              <button type="button" onClick={copy}
                className="min-h-[44px] px-lg py-sm rounded-[8px] bg-white/80 border border-outline-variant inline-flex items-center gap-xs shrink-0 shadow-[0_2px_8px_rgba(26,29,35,0.04)] hover:bg-white transition-colors">
                {copied ? <Check className="w-4 h-4 text-primary-ink" aria-hidden /> : <Copy className="w-4 h-4 text-primary-ink" aria-hidden />}
                <span className="text-label-md font-bold">{copied ? "복사됨" : "문구 복사"}</span>
              </button>
            </div>
            {/* 12-04: 고쳐 쓸 수 있는 문구 칸. 바깥 틀은 양각(위쪽 밝은 테두리 + 아래 그림자), 글 칸은 살짝 들어간 음영 */}
            <div className="rounded-md bg-gradient-to-b from-white to-[#F4F6F8] border border-[#E5E8EB] border-l-4 border-l-primary p-sm lg:p-md
                            shadow-[inset_0_1px_0_rgba(255,255,255,1),0_1px_2px_rgba(25,31,40,0.06),0_8px_20px_rgba(25,31,40,0.08)]">
              <div className="flex items-center justify-between gap-sm px-sm pb-xs">
                <label htmlFor="listing-draft" className="text-label-sm font-bold text-on-surface-muted inline-flex items-center gap-xs"><Pencil className="w-3.5 h-3.5" aria-hidden />눌러서 고치거나 더 쓸 수 있어요</label>
                {edited && (
                  <button type="button" onClick={() => { setEdited(false); setDraft(listing); }}
                    className="min-h-[32px] px-sm rounded-[8px] text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs hover:bg-surface-muted">
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden />원래 문구로
                  </button>
                )}
              </div>
              <textarea id="listing-draft" ref={draftRef} value={draft} rows={draftRows} spellCheck={false}
                onChange={(e) => { setDraft(e.target.value); setEdited(true); cursorRef.current = e.target.selectionStart; }}
                onSelect={(e) => { cursorRef.current = e.currentTarget.selectionStart; }}
                className="block w-full resize-y rounded-[10px] bg-[#F9FAFB] border border-[#E1E4E8] px-md lg:px-lg py-md
                           text-[16px] lg:text-body-md font-semibold leading-[1.55] tracking-[-0.02em] text-[#191F28]
                           shadow-[inset_0_2px_4px_rgba(25,31,40,0.08),inset_0_-1px_0_rgba(255,255,255,0.9)]
                           focus:outline-none focus:bg-white focus:border-primary focus:shadow-[inset_0_2px_4px_rgba(25,31,40,0.06),0_0_0_3px_rgba(25,31,40,0.10)] transition-[background-color,box-shadow,border-color]" />
              {/* 자주 쓰는 문구 */}
              <div className="flex flex-col gap-xs pt-sm px-xs">
                <div className="flex items-center justify-between gap-sm">
                  <span className="text-label-sm font-bold text-on-surface-muted">자주 쓰는 문구 <span className="font-medium">· 누르면 글에 들어가요</span></span>
                  <button type="button" onClick={() => setSnippetEdit((v) => !v)}
                    className="min-h-[32px] px-sm rounded-[8px] text-label-sm font-bold text-on-surface-variant hover:bg-surface-muted">{snippetEdit ? "완료" : "편집"}</button>
                </div>
                <div className="flex flex-wrap gap-xs">
                  {snippets.map((t) => (
                    <span key={t} className="inline-flex items-center rounded-full bg-white border border-[#E1E4E8] shadow-[0_1px_2px_rgba(25,31,40,0.06)] max-w-full">
                      <button type="button" onClick={() => putSnippet(t)} title={t}
                        className="min-h-[34px] pl-md pr-md text-label-sm font-bold text-on-surface truncate max-w-[260px] hover:text-primary">{snippetEdit ? t : `+ ${t}`}</button>
                      {snippetEdit && (
                        <button type="button" aria-label={`"${t}" 지우기`} onClick={() => setSnippets((l) => removeSnippet(l, t))}
                          className="min-h-[34px] pr-sm pl-xs text-on-surface-muted hover:text-on-grade-c"><X className="w-3.5 h-3.5" aria-hidden /></button>
                      )}
                    </span>
                  ))}
                  {!snippets.length && <span className="text-label-sm font-bold text-on-surface-muted">아직 저장한 문구가 없어요</span>}
                </div>
                {snippetEdit && (
                  <form className="flex items-center gap-xs" onSubmit={(e) => { e.preventDefault(); saveSnippet(); }}>
                    <label className="sr-only" htmlFor="snippet-new">새 문구</label>
                    <input id="snippet-new" value={snippetDraft} onChange={(e) => setSnippetDraft(e.target.value)} maxLength={SNIPPET_MAX_LEN}
                      placeholder="예: 택배비 포함 가격입니다"
                      className="flex-1 min-w-0 min-h-[40px] px-sm rounded-[8px] bg-white border border-[#E1E4E8] text-[16px] lg:text-body-sm font-bold" />
                    <button type="submit" disabled={!snippetDraft.trim()}
                      className="min-h-[40px] px-md rounded-[8px] bg-primary text-on-primary text-label-md font-bold inline-flex items-center gap-xs shrink-0 disabled:opacity-40">
                      <Plus className="w-3.5 h-3.5" aria-hidden />추가
                    </button>
                  </form>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-sm flex-wrap pt-sm border-t border-outline-variant/50">
              <div className="flex items-center gap-xs flex-wrap">
                <span className="px-sm py-xs rounded-full bg-white/70 border border-outline-variant/70 text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs"><Check className="w-3 h-3 text-primary-ink" aria-hidden /> 컨디션 점수 포함</span>
                <span className="px-sm py-xs rounded-full bg-white/70 border border-outline-variant/70 text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs"><Check className="w-3 h-3 text-primary-ink" aria-hidden /> 하자 {defects.length}건 반영</span>
                {unverified.length > 0 && <span className="px-sm py-xs rounded-full bg-white/70 border border-outline-variant/70 text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs"><Check className="w-3 h-3 text-primary-ink" aria-hidden /> 미확인 부위 안내</span>}
              </div>
              <span className="text-label-sm font-bold text-on-surface-muted tabular-nums">공백 포함 {draft.length}자</span>
            </div>
          </div>
          <p className="text-body-sm font-bold text-on-surface-variant px-xs">최종 확인과 고지 책임은 판매자에게 있어요</p>
        </section>

        {/* 4. 참고 */}
        <section className="flex flex-col gap-md">
          <h2 className="text-label-md font-bold text-on-surface-muted">참고 · 시세 근거</h2>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch">
            {/* 12-04: "내 실거래" 칸 삭제 (배포 서버에는 장부가 없어 늘 0건). 장부는 가격 계산(같은 모델 3건 이상일 때)에만 쓰인다 */}

            <article className={`${GLASS} lg:col-span-12 h-full p-lg lg:p-xl flex flex-col gap-md`}>
              <div className="flex items-center justify-between">
                <h3 className="text-title-md font-bold">{sell ? "팔 때 시세 근거" : "살 때 시세 근거"}</h3>
                {webLoading
                  ? <span className="text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs"><Loader2 className="w-3.5 h-3.5 animate-spin text-primary-ink" aria-hidden />웹 시세 찾는 중…</span>
                  : <span className="text-label-sm font-bold text-on-surface-variant tabular-nums">{basisItems.length}건{sources.web?.dropped ? ` · 출처 불명 ${sources.web.dropped}건 제외` : ""}</span>}
              </div>
              {!webLoading && webItems.length > 0 && (
                <p className="text-label-sm font-bold text-on-surface-variant">{basisNote}</p>
              )}
              {basisItems.map((w: any, i: number) => (
                <div key={i} className="min-h-[44px] flex items-center justify-between gap-sm pt-sm border-t border-outline-variant/60">
                  <div className="flex items-center gap-sm flex-wrap">
                    {w.url ? <a href={w.url} target="_blank" rel="noreferrer" className="text-body-md font-bold underline decoration-outline">{w.platform}</a> : <span className="text-body-md font-bold">{w.platform}</span>}
                    {sell && domesticItems.length < 3 && isForeign(w.platform) && fFactor !== 1 && <span className="text-label-sm font-bold text-on-surface-muted">해외 ×{fFactor}</span>}
                    {w.type === "real"
                      ? <span className="px-sm py-xs rounded-[8px] bg-grade-s-bg text-on-grade-s inline-flex items-center gap-xs text-label-sm font-bold"><CheckCircle2 className="w-3.5 h-3.5" aria-hidden />판매완료</span>
                      : <span className="px-sm py-xs rounded-[8px] bg-source-ask-bg text-on-source-ask inline-flex items-center gap-xs text-label-sm font-bold"><Tag className="w-3.5 h-3.5" aria-hidden />판매 여부 확인</span>}
                  </div>
                  <span className="flex items-center gap-sm shrink-0">
                    {w.date && <span className="text-body-sm font-bold text-on-surface-variant tabular-nums">{String(w.date).replaceAll("-", ".")}</span>}
                    <span className="text-title-md font-bold tabular-nums">{won(w.price)}</span>
                  </span>
                </div>
              ))}
              {webLoading && (
                <div className="min-h-[44px] flex items-center justify-between gap-md pt-sm border-t border-outline-variant/60" aria-busy="true">
                  <div className="flex items-center gap-sm"><div className="w-20 h-4 rounded-sm bg-[#EEF0F3] animate-pulse" /><div className="w-16 h-5 rounded-[8px] bg-[#EEF0F3] animate-pulse" /></div>
                  <div className="w-24 h-4 rounded-sm bg-[#EEF0F3] animate-pulse" />
                </div>
              )}
              {!webLoading && basisItems.length === 0 && (
                <p className="pt-sm border-t border-outline-variant/60 text-body-sm font-bold text-on-surface-variant">{webItems.length === 0 ? (data.fromHistory ? "저장된 기록에는 웹 시세 목록을 보관하지 않아요. 위에서 '다시 조회'를 누르면 새로 찾아요" : data.webPending ? "웹에서 찾은 가격이 없어요" : "실거래가 충분해 웹 시세는 찾지 않았어요") : sell ? "적정가 계산에 쓸 판매글이 없어요" : "지금 살 수 있는 판매글을 찾지 못했어요"}</p>
              )}
              {/* 구글 검색 추천 위젯은 리포트 맨 아래로 옮김 (12-04) */}
              {/* 12-04: 검색어는 접어 두고 필요할 때 펼쳐 본다 (구글 검색 추천 위젯은 약관상 항상 보여야 해서 접지 않음) */}
              {sources.web?.queries && (
                <details className="group text-label-sm font-bold text-on-surface-muted">
                  <summary className="cursor-pointer select-none list-none inline-flex items-center gap-xs min-h-[32px] hover:text-on-surface-variant">
                    <ChevronLeft className="w-3.5 h-3.5 -rotate-90 group-open:rotate-90 transition-transform" aria-hidden />검색어 보기
                  </summary>
                  <p className="pt-xs break-keep">한국어 · {sources.web.queries.ko}<br />영어 · {sources.web.queries.en}<br />일본어 · {sources.web.queries.ja}</p>
                </details>
              )}
            </article>

            {/* eBay 해외 판매중 (eBay 공식 API). 약관상 다른 시세와 섞지 않고 따로 보여주며, 적정가 계산에는 넣지 않는다 */}
            {!webLoading && sources.web?.ebay && (
              <article className={`${GLASS} lg:col-span-12 h-full p-lg lg:p-xl flex flex-col gap-md`}>
                <div className="flex items-center justify-between gap-sm flex-wrap">
                  <h3 className="text-title-md font-bold">eBay 해외 판매중</h3>
                  <span className="text-label-sm font-bold text-on-surface-variant tabular-nums">{sources.web.ebay.items?.length ?? 0}건{sources.web.ebay.median != null ? ` · 중앙값 약 ${won(sources.web.ebay.median)}` : ""}</span>
                </div>
                {(sources.web.ebay.items?.length ?? 0) === 0 && (
                  <p className="pt-sm border-t border-outline-variant/60 text-body-sm font-bold text-on-surface-variant">eBay에서 같은 상품을 못 찾았어요</p>
                )}
                {sources.web.ebay.items?.map((e: any, i: number) => (
                  <div key={i} className="min-h-[44px] flex items-center justify-between gap-sm pt-sm border-t border-outline-variant/60">
                    <a href={e.url} target="_blank" rel="noreferrer" className="text-body-md font-bold underline decoration-outline min-w-0 truncate">{e.title}</a>
                    <span className="flex items-center gap-sm shrink-0">
                      <span className="text-body-sm font-bold text-on-surface-variant tabular-nums">{e.amount}</span>
                      <span className="text-title-md font-bold tabular-nums">≈{won(e.price)}</span>
                    </span>
                  </div>
                ))}
                <p className="text-label-sm font-bold text-on-surface-muted">eBay 실시간 판매중 가격(1달러 ≈ 1,400원, 배송비 제외)이에요. 참고용이라 세컨룩 적정가 계산에는 넣지 않았어요</p>
              </article>
            )}
          </div>
        </section>

        {/* 구글 검색 추천: 구글 검색 결과를 쓸 때 약관상 반드시 표시해야 하는 위젯 (구글이 준 HTML 그대로, iframe에 격리)
            12-04: 눈에 덜 띄게 리포트 맨 아래에 제목 없이 작게 둔다. 위젯 안 내용·모양은 바꾸지 않는다 */}
        {sources.web?.entry && (
          <div className="pt-lg flex flex-col gap-[2px] w-full">
            <span className="text-[10px] font-bold text-on-surface-muted/80 text-center">시세 검색 출처</span>
            <iframe title="Google 검색 추천" srcDoc={`<base target="_blank">${sources.web.entry}`} sandbox="allow-popups allow-popups-to-escape-sandbox"
              style={{ height: 56 * Math.max(1, sources.web.entryCount ?? 1) }} className="w-full border-0 bg-transparent" scrolling="no" />
          </div>
        )}

        <footer className="pt-md text-center">
          <p className="text-body-sm font-bold text-on-surface-variant tabular-nums">{meta.uploadMs != null ? `사진 올리기 ${(meta.uploadMs / 1000).toFixed(1)}초 · ` : ""}분석 {(meta.inspectMs / 1000).toFixed(1)}초{meta.clientMs != null ? ` · 전체 ${(meta.clientMs / 1000).toFixed(1)}초` : ""}</p>
        </footer>
      </main>

      {/* 미확인 부위 사진 추가 */}
      {sheet && (
        <div className="fixed inset-0 z-50 bg-on-surface/35 backdrop-blur-sm flex items-center justify-center p-lg" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}>
          <div className="w-full max-w-[440px] rounded-lg bg-white/95 backdrop-blur-xl border border-white p-xl shadow-[0_20px_48px_rgba(26,29,35,0.16)] flex flex-col gap-md">
            <div className="flex items-start justify-between gap-sm">
              <div className="flex flex-col gap-xs">
                <h3 className="text-title-md font-bold">{sheet} 사진 추가</h3>
                <p className="text-body-sm font-bold text-on-surface-variant">이 부위 사진을 올리면 {grade.range.join("~")} 범위가 확정 등급으로 바뀌어요</p>
              </div>
              <button type="button" aria-label="닫기" onClick={closeSheet} className="w-[36px] h-[36px] rounded-full bg-white/70 border border-outline-variant text-on-surface-variant inline-flex items-center justify-center shrink-0 hover:text-on-surface"><X className="w-4 h-4" /></button>
            </div>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f?.type.startsWith("image/")) setPicked(f); }}
              className="w-full min-h-[140px] rounded-md border border-dashed border-outline bg-white/50 p-lg flex flex-col items-center justify-center gap-xs cursor-pointer hover:border-primary transition-colors">
              <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => setPicked(e.target.files?.[0] ?? null)} />
              {picked ? <img src={URL.createObjectURL(picked)} alt="선택한 사진" className="h-24 rounded-[8px] object-cover" /> : <Camera className="w-6 h-6 text-primary-ink" aria-hidden />}
              <span className="text-label-md font-bold">{picked ? `${picked.name} 선택됨` : "사진 선택 또는 드래그하여 업로드"}</span>
              <span className="text-body-sm font-bold text-on-surface-variant">안쪽 스티치가 잘 보이게 찍어주세요</span>
            </label>
            {photos.length >= 10 && <p className="text-label-sm font-bold text-on-grade-c">사진이 이미 10장이에요. 마지막 사진 대신 들어가요</p>}
            <button type="button" disabled={!picked || adding}
              onClick={async () => { if (picked) { await onAddPhoto(picked); setSheet(null); setPicked(null); } }}
              className="min-h-[44px] px-md py-sm rounded-[8px] bg-primary text-on-primary text-label-md font-bold inline-flex items-center justify-center gap-xs disabled:opacity-50 disabled:cursor-not-allowed">
              {adding ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden />다시 검수하는 중…</> : "검수에 반영하기"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
