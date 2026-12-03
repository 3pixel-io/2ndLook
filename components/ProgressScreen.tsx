"use client";
// 화면 2: 진행 (요청은 한 번이지만, 사용자가 기다리는 동안 단계를 보여 준다)
import { useEffect, useState } from "react";
import { Check, Loader2, Circle } from "lucide-react";
import { Card } from "./ui";
import type { Photo } from "./UploadScreen";

const STEPS = ["옷 알아보는 중", "부위별 하자 찾는 중", "가격 계산 중"];

export function ProgressScreen({ photos, done }: { photos: Photo[]; done: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t1 = setTimeout(() => setStep(1), 2500);  // 2.5초 뒤 하자 찾기
    return () => clearTimeout(t1);
  }, []);
  useEffect(() => { if (done) setStep(2); }, [done]);

  return (
    <div className="flex flex-col gap-2xl pt-lg lg:max-w-[640px] lg:mx-auto lg:pt-3xl">
      <header className="flex flex-col gap-xs">
        <span className="text-label-md font-bold text-primary-ink">검수 진행</span>
        <h1 className="text-headline-lg font-bold">올린 사진을 살펴보고 있어요</h1>
        <p className="text-body-sm font-bold text-on-surface-variant">사진 {photos.length}장을 바탕으로 모델과 하자를 확인하는 중이에요</p>
      </header>
      <div className="flex gap-sm overflow-x-auto pb-xs">
        {photos.map((p) => (
          <div key={p.id} className="w-16 h-16 shrink-0 rounded-[8px] overflow-hidden glass">
            <img src={p.url} alt={p.slot ?? "사진"} className="w-full h-full object-cover" />
          </div>
        ))}
      </div>
      <Card className="flex flex-col gap-md">
        {STEPS.map((s, i) => {
          const state = i < step ? "완료" : i === step ? "진행 중" : "대기";
          return (
            <div key={s} className="flex items-center gap-md min-h-[44px]">
              <span className={`w-8 h-8 rounded-full flex items-center justify-center ${state === "완료" ? "bg-primary text-white" : state === "진행 중" ? "bg-primary-soft text-primary-ink" : "bg-surface-muted text-on-surface-variant"}`}>
                {state === "완료" ? <Check className="w-4 h-4" /> : state === "진행 중" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Circle className="w-3 h-3" />}
              </span>
              <span className="flex-1 text-label-lg font-bold">{s}</span>
              <span className={`text-label-sm font-bold ${state === "대기" ? "text-on-surface-variant" : "text-primary-ink"}`}>{state}</span>
            </div>
          );
        })}
      </Card>
      <p className="text-label-sm font-bold text-on-surface-variant text-center">보통 10초 안팎 걸려요</p>
    </div>
  );
}
