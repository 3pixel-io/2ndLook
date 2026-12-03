"use client";
// 등급 확정 체크리스트: 사진으로 확인 못 한 부위를 판매자가 직접 보고 답하면 등급 범위(B~C)가 한 등급으로 확정된다
// - 사진 추가가 어려울 때의 간단한 대안. 답은 판매글의 하자 문구에 반영된다
import { useState } from "react";
import { Camera, CheckCircle2, ClipboardCheck, Loader2, RotateCcw } from "lucide-react";

type Answer = "ok" | "Gentle" | "Moderate" | "Fair";
const OPTIONS: { v: Answer; label: string; cls: string }[] = [
  { v: "ok", label: "깨끗해요", cls: "bg-grade-s-bg text-on-grade-s border-on-grade-s/40" },
  { v: "Gentle", label: "사용감 조금", cls: "bg-grade-a-bg text-on-grade-a border-on-grade-a/40" },
  { v: "Moderate", label: "눈에 띄는 하자", cls: "bg-grade-b-bg text-on-grade-b border-on-grade-b/40" },
  { v: "Fair", label: "구멍·찢어짐·수선", cls: "bg-grade-c-bg text-on-grade-c border-on-grade-c/40" },
];
const LABEL: Record<Answer, string> = { ok: "깨끗해요", Gentle: "사용감 조금", Moderate: "눈에 띄는 하자", Fair: "구멍·찢어짐·수선" };

export function CheckList({ parts, range, checked, initial, confirming, onConfirm, onReset, onPhoto, submitLabel = "체크한 내용으로 등급 확정" }: {
  parts: string[];                       // 미확인 부위 (체크 전 원본)
  range: string[];                       // 지금 등급 범위
  checked?: Record<string, Answer>;      // 이미 확정했으면 그 답 (요약만 보여줌)
  initial?: Record<string, Answer>;      // 다시 체크할 때 미리 골라 둘 답
  confirming: boolean;
  onConfirm: (answers: Record<string, Answer>) => void;
  onReset?: () => void;                  // 요약에서 '다시 체크' (없으면 버튼 숨김)
  submitLabel?: string;
  onPhoto: (part: string) => void;       // 사진으로 확인하기 (기존 사진 추가 창)
}) {
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => Object.fromEntries(Object.entries(initial ?? {}).filter(([p]) => parts.includes(p))));
  const done = parts.every((p) => answers[p]);

  // 확정 후: 답 요약 + 다시 체크
  if (checked) {
    return (
      <div className="rounded-md bg-white/55 backdrop-blur-lg border border-white/80 p-md flex flex-col gap-sm">
        <div className="flex items-center justify-between gap-sm flex-wrap">
          <span className="text-label-lg font-bold inline-flex items-center gap-xs text-primary-ink">
            <CheckCircle2 className="w-4 h-4" aria-hidden />체크리스트로 {range.join("~")} 등급 확정
          </span>
          {onReset && <button type="button" onClick={onReset}
            className="min-h-[36px] px-sm rounded-[8px] border border-outline-variant bg-white/70 text-label-sm font-bold text-on-surface-variant inline-flex items-center gap-xs hover:text-on-surface">
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />다시 체크
          </button>}
        </div>
        <ul className="flex flex-wrap gap-xs">
          {Object.entries(checked).map(([p, a]) => (
            <li key={p} className="px-sm py-xs rounded-full bg-white/70 border border-outline-variant/70 text-label-sm font-bold">{p} · {LABEL[a]}</li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="rounded-md bg-white/55 backdrop-blur-lg border border-white/80 p-md flex flex-col gap-md">
      <div className="flex flex-col gap-xs">
        <h3 className="text-title-md font-bold inline-flex items-center gap-xs"><ClipboardCheck className="w-5 h-5 text-primary-ink" aria-hidden />등급 확정 체크리스트</h3>
        <p className="text-body-sm font-bold text-on-surface-variant">사진으로 못 본 부위를 직접 보고 골라 주세요. 지금은 {range.join("~")} 범위예요</p>
      </div>
      <ol className="flex flex-col gap-md">
        {parts.map((p, i) => (
          <li key={p} className="flex flex-col gap-xs">
            <div className="flex items-center justify-between gap-sm">
              <span className="text-label-lg font-bold">{i + 1}. {p}</span>
              <button type="button" onClick={() => onPhoto(p)} className="text-label-sm font-bold text-primary-ink inline-flex items-center gap-xs hover:underline">
                <Camera className="w-3.5 h-3.5" aria-hidden />사진으로 확인
              </button>
            </div>
            <div role="radiogroup" aria-label={`${p} 상태`} className="grid grid-cols-2 sm:grid-cols-4 gap-xs">
              {OPTIONS.map((o) => {
                const on = answers[p] === o.v;
                return (
                  <button key={o.v} type="button" role="radio" aria-checked={on} onClick={() => setAnswers((a) => ({ ...a, [p]: o.v }))}
                    className={`min-h-[44px] px-sm rounded-[8px] border text-label-md font-bold transition-colors ${on ? `${o.cls} ring-2 ring-offset-1 ring-current` : "bg-white/70 border-outline-variant text-on-surface-variant hover:border-primary"}`}>
                    {o.label}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
      <button type="button" disabled={!done || confirming} onClick={() => onConfirm(answers)}
        className="min-h-[44px] px-md py-sm rounded-[8px] bg-primary text-on-primary text-label-md font-bold inline-flex items-center justify-center gap-xs disabled:opacity-50 disabled:cursor-not-allowed">
        {confirming ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden />확정하는 중…</> : done ? submitLabel : `${parts.filter((p) => !answers[p]).length}개 부위를 골라 주세요`}
      </button>
    </div>
  );
}
