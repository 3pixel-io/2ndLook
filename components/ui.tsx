// 공통 UI 조각 (Stitch 2ndLook 디자인 기준)
import { GemBadge, gemKindOf } from "./GemBadge";
import { AlertCircle, Circle, CircleDot, CircleDashed } from "lucide-react";

export const won = (n?: number | null) => (n == null ? "-" : `${n.toLocaleString("ko-KR")}원`);

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <article className={`glass rounded-md p-md ${className}`}>{children}</article>;
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-label-md font-bold text-on-surface-muted">{children}</h2>
      {right && <span className="text-label-sm font-bold text-on-surface-muted tabular-nums">{right}</span>}
    </div>
  );
}

/** 금속 메달 등급 배지: S·A 금 / B 은 / C 동 / 범위(B~C 등)는 은동 */
export function GradeBadge({ range }: { range: string[] }) {
  const label = range.join("~");
  return <GemBadge label={label} kind={gemKindOf(range)} size={64} />;
}

const SEV: Record<string, { cls: string; icon: React.ReactNode }> = {
  Gentle: { cls: "bg-grade-s-bg text-on-grade-s", icon: <Circle className="w-3 h-3" aria-hidden /> },
  Moderate: { cls: "bg-grade-b-bg text-on-grade-b", icon: <CircleDot className="w-3 h-3" aria-hidden /> },
  Fair: { cls: "bg-grade-c-bg text-on-grade-c", icon: <AlertCircle className="w-3 h-3" aria-hidden /> },
};
export function SeverityChip({ severity }: { severity: string }) {
  const s = SEV[severity] ?? SEV.Gentle;
  return <span className={`px-xs py-xs rounded-[6px] inline-flex items-center gap-xs shrink-0 text-label-sm font-bold ${s.cls}`}>{s.icon}{severity}</span>;
}

/** 가격 신뢰도 5칸 게이지 */
export function Gauge({ score }: { score: number }) {
  return (
    <div className="flex items-center gap-xs" aria-label={`가격 신뢰도 5칸 중 ${score}칸`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`w-3.5 h-2 rounded-sm ${i <= score ? "bg-primary" : "bg-surface border border-outline-variant"}`} />
      ))}
      <span className="ml-xs text-label-sm font-bold text-on-surface-muted tabular-nums">{score}/5</span>
    </div>
  );
}

export function UnverifiedChip({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="min-h-[44px] px-md py-xs rounded-[8px] border border-dashed border-outline bg-white/40 text-on-surface-variant inline-flex items-center gap-xs hover:border-primary hover:text-primary-ink transition-colors">
      <CircleDashed className="w-4 h-4" aria-hidden />
      <span className="text-label-md font-bold">미확인 · {label}</span>
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string; on?: string; off?: string }[]; onChange: (v: T) => void; label: string; // on/off: 버튼별 색 (12-04 팔 때 파랑·살 때 빨강)
}) {
  return (
    <div role="tablist" aria-label={label} className="glass grid p-xs rounded-md gap-xs" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-[44px] rounded-[8px] inline-flex items-center justify-center text-label-lg font-bold transition-colors ${value === o.value ? (o.on ?? "bg-primary text-on-primary shadow-[0_2px_10px_rgba(25,31,40,0.22)]") : (o.off ?? "text-on-surface-variant hover:bg-surface-muted")}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
