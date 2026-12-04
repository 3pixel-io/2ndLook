"use client";
// 화면 1: 업로드 (카테고리 칩 → 상품명 → 사진 한 번에 여러 장 → 팔 때/살 때 → 검수 시작)
// 12-04: 부위별 칸을 없애고 찍을 부위는 안내 문구로만 보여준다. 어느 사진이 무엇인지는 AI가 분류한다(photoViews)
import { Camera, HelpCircle, History, ImagePlus, Loader2, Sparkles, Trash2, X } from "lucide-react";
import type { HistoryRecord } from "@/lib/history";
import { Card, Segmented } from "./ui";

export type Category = "auto" | "top" | "bottom" | "outer" | "bag" | "shoes";
export type Mode = "sell" | "buy";
export interface Photo { id: string; file: Blob; url: string; slot?: string }

export const MAX_PHOTOS = 10;

const CATEGORIES: { value: Category; label: string }[] = [
  { value: "auto", label: "✨ 자동" }, { value: "top", label: "상의" }, { value: "bottom", label: "하의" },
  { value: "outer", label: "아우터" }, { value: "bag", label: "가방" }, { value: "shoes", label: "신발" },
];

export const GUIDE: Record<Category, string[]> = {
  auto: ["앞", "뒤", "목·택", "소매·밑단", "하자 부위", "케어택"],
  top: ["앞", "뒤", "목·택", "겨드랑이", "소맷부리", "하자 부위"],
  bottom: ["앞", "뒤", "허리·버튼", "가랑이", "밑단", "케어택"],
  outer: ["앞", "뒤", "지퍼·단추", "안감", "소맷부리", "하자 부위"],
  bag: ["앞", "뒤", "손잡이", "모서리·바닥", "안감", "지퍼"],
  shoes: ["옆", "위", "밑창", "뒤꿈치 안쪽", "택", "하자 부위"],
};

export function UploadScreen({ category, setCategory, name, setName, photos, addPhotos, removePhoto, mode, setMode, onStart, error, preparing = null, clearPhotos, history = [], onOpenHistory, onDeleteHistory, onHelp }: {
  category: Category; setCategory: (c: Category) => void;
  name: string; setName: (s: string) => void; // 상품명 (선택): 식별·웹 시세 검색어에 쓴다
  photos: Photo[]; addPhotos: (files: File[], slot?: string) => void; removePhoto: (id: string) => void;
  mode: Mode; setMode: (m: Mode) => void; onStart: () => void; error: string;
  preparing?: { done: number; total: number } | null; // 사진 줄이는 중이면 진행 표시하고 시작 버튼을 잠근다
  clearPhotos?: () => void; // 사진 전체 지우기 (12-04)
  history?: HistoryRecord[]; onOpenHistory?: (id: string) => void; onDeleteHistory?: (id: string) => void; // 내 검수 기록 (12-04)
  onHelp?: () => void; // 사용법 다시 보기 (12-04)
}) {
  const busy = !!preparing;
  const guide = GUIDE[category];
  return (
    <div className="flex flex-col gap-2xl pb-[120px] lg:pb-3xl lg:grid lg:grid-cols-12 lg:items-start">
      {/* 12-04 모바일 배치 (당근·번개장터 글쓰기처럼): 제목 → 사진 → 검수 목적 → 종류 → 상품명 → 촬영 안내 → 기록, 아래 고정 버튼.
           모바일에서는 두 칸 묶음을 풀고(contents) order로 순서를 바꾼다. 넓은 화면(lg)은 예전 두 칸 그대로 */}
      <div className="contents lg:flex lg:flex-col lg:gap-2xl lg:col-span-7">
      <header className="order-1 flex flex-col gap-xs pt-lg">
        <span className="flex items-center justify-between gap-sm">
          <span className="text-label-md font-bold text-primary-ink">2ndLook · 세컨룩 검수</span>
          {onHelp && <button type="button" onClick={onHelp} className="min-h-[32px] px-sm rounded-full bg-white/60 border border-white/80 text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs"><HelpCircle className="w-3.5 h-3.5" aria-hidden />사용법</button>}
        </span>
        <h1 className="text-display-lg font-bold">사진 한 번이면 끝나요</h1>
        <p className="text-body-sm font-bold text-on-surface-variant">하자·등급·가격·판매글 문구까지</p>
      </header>

      <section className="order-4 flex flex-col gap-sm">
        <h2 className="text-label-md font-bold text-on-surface-muted">무엇을 검수할까요?</h2>
        <div className="flex gap-xs overflow-x-auto pb-xs -mx-lg px-lg">
          {CATEGORIES.map((c) => (
            <button key={c.value} onClick={() => setCategory(c.value)}
              className={`min-h-[44px] px-lg rounded-full shrink-0 text-label-lg font-bold border transition-colors ${category === c.value ? "bg-primary text-on-primary border-primary" : "bg-white/50 text-on-surface-variant border-white/70 hover:bg-white/70"}`}>
              {c.label}
            </button>
          ))}
        </div>
      </section>

      <section className="order-5 flex flex-col gap-sm">
        <label htmlFor="product-name" className="text-label-md font-bold text-on-surface-muted">상품명 <span className="text-on-surface-variant">(선택)</span></label>
        <input id="product-name" type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
          placeholder="예: 리바이스 501 90s USA / 러셀 애슬레틱 하프집업"
          className="min-h-[48px] px-md rounded-md bg-white/60 border border-white/80 text-body-md font-bold placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary" />
        <p className="text-label-sm font-bold text-on-surface-variant">모델명·LOT·연식을 알면 적어 주세요. 시세를 더 정확하게 찾아요</p>
      </section>

      <section className="order-6 flex flex-col gap-sm">
        <h2 className="text-label-md font-bold text-on-surface-muted">이렇게 찍어 주세요</h2>
        <div className="flex flex-wrap gap-xs">
          {guide.map((g) => (
            <span key={g} className="px-md py-xs rounded-full bg-white/60 border border-white/80 text-label-md font-bold text-on-surface">{g}</span>
          ))}
        </div>
        <ul className="text-label-sm font-bold text-on-surface-variant flex flex-col gap-xs list-disc pl-lg">
          <li>순서·이름은 신경 쓰지 않아도 돼요. 어느 사진이 어디인지 AI가 알아서 나눠요</li>
          <li>앞모습은 옷 전체가 나오게 펼쳐서, 택은 글씨가 보이게 가까이</li>
          <li>다 못 찍어도 검수돼요. 안 보인 부위는 검수 뒤에 체크리스트로 물어봐요</li>
        </ul>
      </section>
      {/* 12-04: 내 검수 기록 (이 브라우저에만 저장, 웹 시세 목록은 저장하지 않음) */}
      {history.length > 0 && onOpenHistory && (
        <section className="order-7 flex flex-col gap-sm">
          <h2 className="text-label-md font-bold text-on-surface-muted inline-flex items-center gap-xs"><History className="w-4 h-4" aria-hidden />내 검수 기록 {history.length}건</h2>
          <ul className="flex flex-col gap-xs">
            {history.slice(0, 10).map((h) => (
              <li key={h.id} className="glass rounded-md flex items-center gap-sm p-xs pr-sm">
                <button type="button" onClick={() => onOpenHistory(h.id)} className="flex-1 min-w-0 flex items-center gap-sm text-left min-h-[56px]">
                  {h.thumb ? <img src={h.thumb} alt="" className="w-12 h-12 rounded-[8px] object-cover shrink-0" /> : <span className="w-12 h-12 rounded-[8px] bg-white/60 shrink-0" />}
                  <span className="min-w-0 flex flex-col">
                    <span className="text-label-lg font-bold truncate">{h.title}</span>
                    <span className="text-label-sm font-bold text-on-surface-variant tabular-nums">등급 {h.grade}{h.price ? ` · ${h.price}` : ""} · {new Date(h.savedAt).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} {new Date(h.savedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                </button>
                {onDeleteHistory && (
                  <button type="button" aria-label={`${h.title} 기록 지우기`} onClick={() => onDeleteHistory(h.id)} className="w-9 h-9 rounded-full text-on-surface-variant hover:text-on-grade-c inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
                )}
              </li>
            ))}
          </ul>
          <p className="text-label-sm font-bold text-on-surface-muted">이 기기에만 저장돼요. 웹 시세 목록은 저장하지 않으니, 기록을 연 뒤 '다시 조회'로 새로 찾을 수 있어요</p>
        </section>
      )}
      </div>

      <aside className="contents lg:flex lg:flex-col lg:gap-2xl lg:col-span-5 lg:sticky lg:top-xl lg:pt-lg">

      <section className="order-2 flex flex-col gap-sm">
        {/* 모바일: 사진 칸 줄 — 왼쪽 카메라 칸(장수 표시) + 오른쪽으로 넘기는 사진들 (중고거래 앱 글쓰기 방식) */}
        <div className="lg:hidden flex gap-sm overflow-x-auto -mx-lg px-lg pb-xs">
          <label className={`w-[84px] h-[84px] shrink-0 rounded-md bg-white border border-[#E5E8EB] flex flex-col items-center justify-center gap-xs text-on-surface-variant ${photos.length >= MAX_PHOTOS ? "opacity-50 pointer-events-none" : "cursor-pointer active:bg-surface-muted"}`}>
            <input type="file" accept="image/*" multiple className="sr-only" disabled={photos.length >= MAX_PHOTOS}
              onChange={(e) => { addPhotos(Array.from<File>(e.target.files ?? []).slice(0, MAX_PHOTOS - photos.length)); e.target.value = ""; }} />
            <Camera className="w-6 h-6" aria-hidden />
            <span className="text-label-sm font-bold tabular-nums"><span className={photos.length ? "text-on-surface" : ""}>{photos.length}</span>/{MAX_PHOTOS}</span>
            <span className="sr-only">사진 올리기</span>
          </label>
          {photos.map((p, i) => (
            <div key={p.id} className="relative w-[84px] h-[84px] shrink-0 rounded-md overflow-hidden bg-surface-muted">
              <img src={p.url} alt={`사진 ${i + 1}`} className="w-full h-full object-cover" />
              {i === 0 && <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] font-bold text-center py-[1px]">대표</span>}
              <button type="button" aria-label={`사진 ${i + 1} 빼기`} onClick={() => removePhoto(p.id)} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
        {photos.length === 0 && <p className="lg:hidden text-label-sm font-bold text-on-surface-variant">앞·뒤·택·하자 부위를 여러 장 한 번에 올려 주세요 (권장 6장)</p>}

        {/* 큰 업로드 칸 = 파일 선택 칸을 감싼 label: 휴대폰·카카오톡 브라우저에서도 앨범·카메라가 바로 열리고 여러 장을 한 번에 고를 수 있다 */}
        <label className={`hidden lg:flex glass min-h-[96px] rounded-md border-2 border-dashed border-primary/40 items-center justify-center gap-sm text-primary-ink ${photos.length >= MAX_PHOTOS ? "opacity-50 pointer-events-none" : "cursor-pointer"}`}>
          <input type="file" accept="image/*" multiple className="sr-only" disabled={photos.length >= MAX_PHOTOS}
            onChange={(e) => { addPhotos(Array.from<File>(e.target.files ?? []).slice(0, MAX_PHOTOS - photos.length)); e.target.value = ""; }} />
          <ImagePlus className="w-6 h-6" aria-hidden />
          <span className="flex flex-col items-start">
            <span className="text-label-lg font-bold">{photos.length ? "사진 더 올리기" : "사진 올리기"}</span>
            <span className="text-label-sm font-bold text-on-surface-variant">여러 장 한 번에 · 권장 6장, 최대 {MAX_PHOTOS}장 · 지금 {photos.length}장</span>
          </span>
        </label>
        {preparing && (
          <p className="text-label-sm font-bold text-primary-ink inline-flex items-center gap-xs tabular-nums" aria-live="polite">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />사진 정리 중 {preparing.done}/{preparing.total}
          </p>
        )}
        {photos.length > 0 && clearPhotos && (
          <div className="flex justify-end">
            <button type="button" onClick={clearPhotos} disabled={busy}
              className="min-h-[36px] px-sm rounded-[8px] text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs hover:text-on-grade-c disabled:opacity-40">
              <Trash2 className="w-3.5 h-3.5" aria-hidden />사진 전체 지우기 ({photos.length}장)
            </button>
          </div>
        )}
        {photos.length > 0 && (
          <div className="hidden lg:grid grid-cols-4 gap-sm">
            {photos.map((p, i) => (
              <div key={p.id} className="relative aspect-square rounded-[8px] overflow-hidden glass">
                <img src={p.url} alt={`사진 ${i + 1}`} className="w-full h-full object-cover" />
                <span className="absolute bottom-0.5 left-0.5 px-xs rounded bg-black/55 text-white text-[11px] font-bold tabular-nums">{i + 1}</span>
                <button type="button" aria-label={`사진 ${i + 1} 빼기`} onClick={() => removePhoto(p.id)} className="absolute top-0.5 right-0.5 w-6 h-6 rounded-full bg-black/55 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="order-3 flex flex-col gap-sm">
        <h2 className="text-label-md font-bold text-on-surface-muted">검수 목적</h2>
        <Segmented label="검수 목적" value={mode} onChange={setMode} options={[
          { value: "sell", label: "팔 때", on: "bg-chip-active text-white shadow-[0_2px_10px_rgba(43,76,201,0.28)]", off: "text-on-info hover:bg-info-bg/60" },
          { value: "buy", label: "살 때", on: "bg-on-grade-c text-white shadow-[0_2px_10px_rgba(180,35,24,0.28)]", off: "text-on-grade-c hover:bg-grade-c-bg/60" },
        ]} />
        <Card className="!p-md">
          <p className="text-body-sm font-bold text-on-surface-variant flex gap-sm items-start">
            <Sparkles className="w-4 h-4 shrink-0 text-primary mt-0.5" aria-hidden />
            {mode === "sell" ? "적정 판매가와 판매글에 바로 쓸 수 있는 하자 고지 문구를 만들어드려요." : "판매글 사진 기준으로 적정 매수가와 추가 확인이 필요한 부위를 짚어드려요."}
          </p>
        </Card>
      </section>

      {error && <p className="order-3 text-body-sm font-bold text-on-grade-c">{error}</p>}

      {/* 웹: 오른쪽 칸 안의 버튼 */}
      <button onClick={onStart} disabled={photos.length === 0 || busy}
        className="hidden lg:block w-full min-h-[56px] rounded-md bg-primary text-on-primary text-label-lg font-bold shadow-[0_8px_24px_rgba(25,31,40,0.25)] disabled:opacity-40">
        {busy ? `사진 정리 중 ${preparing!.done}/${preparing!.total}` : photos.length === 0 ? "사진을 1장 이상 올려 주세요" : `검수 시작하기 · ${photos.length}장`}
      </button>
      </aside>

      {/* 모바일: 화면 아래 고정 버튼 (흰 바 + 위쪽 얇은 선, 아이폰 홈 막대 여백) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-20 px-lg pt-md pb-[calc(12px+env(safe-area-inset-bottom))] bg-white border-t border-[#E5E8EB]">
        <button onClick={onStart} disabled={photos.length === 0 || busy}
          className="w-full max-w-[430px] mx-auto block min-h-[56px] rounded-md bg-primary text-on-primary text-label-lg font-bold shadow-[0_8px_24px_rgba(25,31,40,0.25)] disabled:opacity-40">
          {busy ? `사진 정리 중 ${preparing!.done}/${preparing!.total}` : photos.length === 0 ? "사진을 1장 이상 올려 주세요" : `검수 시작하기 · ${photos.length}장`}
        </button>
      </div>
    </div>
  );
}
