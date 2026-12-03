"use client";
// 화면 1: 업로드 (카테고리 칩 → 촬영 가이드 → 사진 추가 → 팔 때/살 때 → 검수 시작)
import { useRef } from "react";
import { Camera, Check, ImagePlus, Sparkles, X } from "lucide-react";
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

export function UploadScreen({ category, setCategory, name, setName, photos, addPhotos, removePhoto, mode, setMode, onStart, error }: {
  category: Category; setCategory: (c: Category) => void;
  name: string; setName: (s: string) => void; // 상품명 (선택): 식별·웹 시세 검색어에 쓴다
  photos: Photo[]; addPhotos: (files: File[], slot?: string) => void; removePhoto: (id: string) => void;
  mode: Mode; setMode: (m: Mode) => void; onStart: () => void; error: string;
}) {
  const slotInput = useRef<HTMLInputElement>(null);
  const multiInput = useRef<HTMLInputElement>(null);
  const pendingSlot = useRef<string | undefined>(undefined);
  const guide = GUIDE[category];
  const filled = guide.filter((g) => photos.some((p) => p.slot === g)).length;
  const extras = photos.filter((p) => !p.slot || !guide.includes(p.slot));

  return (
    <div className="flex flex-col gap-2xl pb-[120px] lg:pb-3xl lg:grid lg:grid-cols-12 lg:items-start">
      <div className="flex flex-col gap-2xl lg:col-span-7">
      <header className="flex flex-col gap-xs pt-lg">
        <span className="text-label-md font-bold text-primary-ink">2ndLook · 세컨룩 검수</span>
        <h1 className="text-display-lg font-bold">사진 한 번이면 끝나요</h1>
        <p className="text-body-sm font-bold text-on-surface-variant">하자·등급·가격·판매글 문구까지</p>
      </header>

      <section className="flex flex-col gap-sm">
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

      <section className="flex flex-col gap-sm">
        <label htmlFor="product-name" className="text-label-md font-bold text-on-surface-muted">상품명 <span className="text-on-surface-variant">(선택)</span></label>
        <input id="product-name" type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
          placeholder="예: 리바이스 501 90s USA / 러셀 애슬레틱 하프집업"
          className="min-h-[48px] px-md rounded-md bg-white/60 border border-white/80 text-body-md font-bold placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary" />
        <p className="text-label-sm font-bold text-on-surface-variant">모델명·LOT·연식을 알면 적어 주세요. 시세를 더 정확하게 찾아요</p>
      </section>

      <section className="flex flex-col gap-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-label-md font-bold text-on-surface-muted">촬영 가이드</h2>
          <span className="text-label-sm font-bold text-primary-ink tabular-nums">{filled} / 6장 채워짐</span>
        </div>
        <p className="text-label-sm font-bold text-on-surface-variant">칸을 다 채우지 않아도 검수할 수 있어요. 채울수록 정확해져요</p>
        <div className="grid grid-cols-3 gap-sm">
          {guide.map((g) => {
            const p = photos.find((x) => x.slot === g);
            return (
              <div key={g} className="relative">
                <button type="button" onClick={() => { pendingSlot.current = g; slotInput.current?.click(); }}
                  className="glass w-full aspect-square rounded-[8px] overflow-hidden flex flex-col items-center justify-center gap-xs text-on-surface-variant">
                  {p ? <img src={p.url} alt={g} className="absolute inset-0 w-full h-full object-cover" /> : <Camera className="w-5 h-5" aria-hidden />}
                  <span className={`relative text-label-sm font-bold ${p ? "mt-auto mb-xs px-xs rounded bg-white/80 text-on-surface" : ""}`}>{g}</span>
                  {p && <span className="absolute top-xs left-xs w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center"><Check className="w-3 h-3" /></span>}
                </button>
                {p && <button aria-label={`${g} 사진 빼기`} onClick={() => removePhoto(p.id)} className="absolute top-xs right-xs w-6 h-6 rounded-full bg-black/50 text-white flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>}
              </div>
            );
          })}
        </div>
        <input ref={slotInput} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) addPhotos([f], pendingSlot.current); e.target.value = ""; }} />
      </section>
      </div>

      <aside className="flex flex-col gap-2xl lg:col-span-5 lg:sticky lg:top-xl lg:pt-lg">

      <section className="flex flex-col gap-sm">
        <button type="button" onClick={() => multiInput.current?.click()} disabled={photos.length >= MAX_PHOTOS}
          className="glass min-h-[64px] rounded-md flex items-center justify-center gap-sm text-primary-ink disabled:opacity-50">
          <ImagePlus className="w-5 h-5" aria-hidden />
          <span className="flex flex-col items-start">
            <span className="text-label-lg font-bold">사진 추가하기</span>
            <span className="text-label-sm font-bold text-on-surface-variant">권장 6장, 최대 10장 · 지금 {photos.length}장</span>
          </span>
        </button>
        <input ref={multiInput} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { addPhotos(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        {extras.length > 0 && (
          <div className="flex gap-sm overflow-x-auto pb-xs">
            {extras.map((p) => (
              <div key={p.id} className="relative w-16 h-16 shrink-0 rounded-[8px] overflow-hidden">
                <img src={p.url} alt="추가 사진" className="w-full h-full object-cover" />
                <button aria-label="사진 빼기" onClick={() => removePhoto(p.id)} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/50 text-white flex items-center justify-center"><X className="w-3 h-3" /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-sm">
        <h2 className="text-label-md font-bold text-on-surface-muted">검수 목적</h2>
        <Segmented label="검수 목적" value={mode} onChange={setMode} options={[{ value: "sell", label: "팔 때" }, { value: "buy", label: "살 때" }]} />
        <Card className="!p-md">
          <p className="text-body-sm font-bold text-on-surface-variant flex gap-sm items-start">
            <Sparkles className="w-4 h-4 shrink-0 text-primary mt-0.5" aria-hidden />
            {mode === "sell" ? "적정 판매가와 판매글에 바로 쓸 수 있는 하자 고지 문구를 만들어드려요." : "판매글 사진 기준으로 적정 매수가와 추가 확인이 필요한 부위를 짚어드려요."}
          </p>
        </Card>
      </section>

      {error && <p className="text-body-sm font-bold text-on-grade-c">{error}</p>}

      {/* 웹: 오른쪽 칸 안의 버튼 */}
      <button onClick={onStart} disabled={photos.length === 0}
        className="hidden lg:block w-full min-h-[56px] rounded-md bg-primary text-on-primary text-label-lg font-bold shadow-[0_8px_24px_rgba(78,100,77,0.35)] disabled:opacity-40">
        {photos.length === 0 ? "사진을 1장 이상 올려 주세요" : `검수 시작하기 · ${photos.length}장`}
      </button>
      </aside>

      {/* 모바일: 화면 아래 고정 버튼 */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 p-lg bg-gradient-to-t from-primary-soft via-primary-soft/90 to-transparent">
        <button onClick={onStart} disabled={photos.length === 0}
          className="w-full max-w-[430px] mx-auto block min-h-[56px] rounded-md bg-primary text-on-primary text-label-lg font-bold shadow-[0_8px_24px_rgba(78,100,77,0.35)] disabled:opacity-40">
          {photos.length === 0 ? "사진을 1장 이상 올려 주세요" : `검수 시작하기 · ${photos.length}장`}
        </button>
      </div>
    </div>
  );
}
