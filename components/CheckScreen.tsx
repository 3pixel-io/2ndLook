"use client";
// 화면 2.5: 리포트 전 등급 확정 체크리스트 — 사진으로 확인 못 한 부위가 있을 때만 나온다
// (부위별 가이드 사진을 모두 올렸으면 건너뜀, app/page.tsx의 needCheck)
import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { CheckList } from "./CheckList";
import type { Photo } from "./UploadScreen";

export function CheckScreen({ parts, range, initial, photos, confirming, adding, error, onConfirm, onSkip, onAddPhoto }: {
  parts: string[]; range: string[]; initial?: Record<string, any>; photos: Photo[];
  confirming: boolean; adding: boolean; error: string;
  onConfirm: (answers: Record<string, any>) => void; onSkip: () => void; onAddPhoto: (file: File) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [part, setPart] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-xl pt-lg pb-3xl lg:max-w-[640px] lg:mx-auto lg:pt-3xl">
      <header className="flex flex-col gap-xs">
        <span className="text-label-md font-bold text-primary-ink">검수 거의 끝났어요</span>
        <h1 className="text-headline-lg font-bold">사진에 안 보인 부위만 확인할게요</h1>
        <p className="text-body-sm font-bold text-on-surface-variant text-pretty">
          지금은 등급이 {range.join("~")} 범위예요. 아래 {parts.length}곳을 직접 보고 고르면 등급이 하나로 확정돼요
        </p>
      </header>
      <div className="flex gap-sm overflow-x-auto pb-xs">
        {photos.map((p) => (
          <div key={p.id} className="w-14 h-14 shrink-0 rounded-[8px] overflow-hidden glass">
            <img src={p.url} alt={p.slot ?? "사진"} className="w-full h-full object-cover" />
          </div>
        ))}
      </div>

      <CheckList parts={parts} range={range} initial={initial} confirming={confirming} submitLabel="확정하고 결과 보기"
        onConfirm={onConfirm} onPhoto={(p) => { setPart(p); fileRef.current?.click(); }} />
      <input ref={fileRef} type="file" accept="image/*" className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onAddPhoto(f); e.target.value = ""; }} />

      {adding && (
        <p className="text-body-sm font-bold text-primary-ink inline-flex items-center gap-xs">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden />{part ? `${part} 사진으로` : "추가한 사진으로"} 다시 검수하는 중…
        </p>
      )}
      {error && <p className="text-body-sm font-bold text-on-grade-c">{error}</p>}

      <button type="button" onClick={onSkip} disabled={confirming || adding}
        className="self-center min-h-[44px] px-lg text-label-md font-bold text-on-surface-variant underline underline-offset-4 hover:text-on-surface disabled:opacity-50">
        건너뛰고 범위({range.join("~")})로 결과 보기
      </button>
    </div>
  );
}
