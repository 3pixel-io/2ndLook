"use client";
// 처음 접속할 때 뜨는 간단 사용설명 (12-04). 닫으면 이 브라우저에서는 다시 안 뜨고, 업로드 화면의 '사용법'으로 다시 볼 수 있다
import { Camera, ClipboardCheck, FileText, X } from "lucide-react";
import { GradeGuide } from "./GradeGuide";

export const ONBOARD_KEY = "2ndlook.onboarded.v1";

const STEPS = [
  { icon: Camera, title: "사진 올리기", body: "옷 전체 앞·뒤, 택, 하자 부위를 여러 장 올려 주세요 (최대 10장). 상품명을 알면 적어 주면 더 정확해요." },
  { icon: ClipboardCheck, title: "AI 검수", body: "몇 초 만에 등급·하자·연도를 판정해요. 사진으로 안 보이는 부위는 체크리스트로 확인해요." },
  { icon: FileText, title: "리포트", body: "팔 때는 적정 판매가, 살 때는 판매글 최저가를 보여줘요. AI 판매글을 고쳐서 복사하고, 검수 카드도 저장할 수 있어요." },
];

export function Onboarding({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] bg-on-surface/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-md" role="dialog" aria-modal="true" aria-labelledby="onboard-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-[460px] max-h-[88vh] max-h-[88dvh] overflow-y-auto overscroll-contain rounded-lg bg-white border border-[#E5E8EB] p-lg pb-[calc(16px+env(safe-area-inset-bottom))] shadow-[0_20px_48px_rgba(26,29,35,0.18)] flex flex-col gap-lg">
        <div className="flex items-start justify-between gap-sm">
          <div className="flex flex-col gap-xs">
            <span className="text-label-md font-bold text-primary-ink">2ndLook · 세컨룩</span>
            <h2 id="onboard-title" className="text-headline-md font-bold">사진 한 번이면 끝나는 중고 옷 검수</h2>
          </div>
          <button type="button" aria-label="닫기" onClick={onClose} className="w-9 h-9 rounded-full bg-white/70 border border-outline-variant text-on-surface-variant inline-flex items-center justify-center shrink-0"><X className="w-4 h-4" /></button>
        </div>

        <ol className="flex flex-col gap-md">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-md items-start">
              <span className="w-9 h-9 rounded-full bg-primary-soft text-primary-ink inline-flex items-center justify-center shrink-0"><s.icon className="w-4 h-4" aria-hidden /></span>
              <span className="flex flex-col gap-xs">
                <span className="text-label-lg font-bold">{i + 1}. {s.title}</span>
                <span className="text-body-sm font-bold text-on-surface-variant leading-relaxed">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-sm pt-sm border-t border-outline-variant/60">
          <span className="text-label-md font-bold text-on-surface-muted">등급 기준</span>
          <GradeGuide compact />
        </div>

        <button type="button" onClick={onClose} className="w-full min-h-[52px] rounded-md bg-primary text-on-primary text-label-lg font-bold">시작하기</button>
      </div>
    </div>
  );
}
