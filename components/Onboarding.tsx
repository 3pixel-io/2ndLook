"use client";
// 처음 접속할 때 뜨는 간단 사용설명 (12-04 v2: 세 줄로 줄임). 닫으면 이 브라우저에서는 다시 안 뜨고, 업로드 화면의 '사용법'으로 다시 볼 수 있다
// 등급 기준은 리포트의 '등급 기준 보기'에 있다
import { Camera, FileText, Sparkles, X } from "lucide-react";

// v2: 새 설명으로 바꿨으니, 예전 설명을 이미 닫은 사람에게도 한 번 더 보여준다
export const ONBOARD_KEY = "2ndlook.onboarded.v2";

const STEPS = [
  { icon: Camera, title: "사진 올리기", body: "옷 앞·뒤, 택, 하자 부위를 찍어 올려요" },
  { icon: Sparkles, title: "AI 검수", body: "몇 초 만에 등급과 하자를 찾아요" },
  { icon: FileText, title: "리포트", body: "적정 판매가와 AI 판매글을 바로 받아요" },
];

export function Onboarding({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] bg-on-surface/40 backdrop-blur-sm flex items-center justify-center p-lg" role="dialog" aria-modal="true" aria-labelledby="onboard-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="relative w-full max-w-[360px] rounded-lg bg-white border border-[#E5E8EB] p-xl shadow-[0_20px_48px_rgba(26,29,35,0.18)] flex flex-col gap-lg">
        <button type="button" aria-label="닫기" onClick={onClose}
          className="absolute top-md right-md w-9 h-9 rounded-full text-on-surface-variant inline-flex items-center justify-center hover:bg-surface-muted"><X className="w-4 h-4" /></button>

        <div className="flex flex-col gap-xs pr-2xl">
          <span className="text-label-sm font-bold text-on-surface-muted">2ndLook · 세컨룩</span>
          <h2 id="onboard-title" className="text-title-md font-black leading-snug">사진만 올리면<br />중고 옷 검수 끝</h2>
        </div>

        <ol className="flex flex-col gap-md">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-md items-center">
              <span className="w-10 h-10 rounded-full bg-primary text-on-primary inline-flex items-center justify-center shrink-0"><s.icon className="w-4 h-4" aria-hidden /></span>
              <span className="flex flex-col">
                <span className="text-label-lg font-bold">{i + 1}. {s.title}</span>
                <span className="text-body-sm text-on-surface-variant">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>

        <button type="button" onClick={onClose} className="w-full min-h-[52px] rounded-md bg-primary text-on-primary text-label-lg font-bold">시작하기</button>
      </div>
    </div>
  );
}
