// 등급 보석 배지 (12-04) — 각진 육각 보석 + 가운데 흰 동전 + 바닥 그림자 (멤버십 등급 배지처럼)
// ⚠ S 다이아 색(하늘색·보랏빛)은 확정. 아래 S 팔레트의 색 계열을 바꾸지 않는다
import { useId } from "react";

export type GemKind = "diamond" | "gold" | "silver" | "bronze" | "silver-bronze";

// 면 6개 색 (위 오른쪽부터 시계 방향), 안쪽 윗면 그라데이션, 글자 색
const PALETTE: Record<GemKind, { facets: string[]; top: [string, string]; ink: string }> = {
  diamond: { facets: ["#BDE4F8", "#8CC8EE", "#9FB8F0", "#C9C3F5", "#D8D4FA", "#EAF8FF"], top: ["#F7FCFF", "#B9E2F7"], ink: "#2D6A9C" },
  gold: { facets: ["#FFD45C", "#F0A922", "#D98A12", "#E8A42A", "#FFC94A", "#FFE79A"], top: ["#FFF3C4", "#FFCF4D"], ink: "#B87A06" },
  silver: { facets: ["#D9DEE5", "#AEB6C2", "#8F98A6", "#A8B0BC", "#CCD2DA", "#F1F3F6"], top: ["#FFFFFF", "#D2D8E0"], ink: "#5E6877" },
  bronze: { facets: ["#E8A877", "#C9773F", "#A85A28", "#BF6E3A", "#DD9967", "#F6CDAE"], top: ["#FBE2CF", "#E3A170"], ink: "#9A5428" },
  "silver-bronze": { facets: ["#D9DEE5", "#AEB6C2", "#A85A28", "#C9773F", "#E8A877", "#F1F3F6"], top: ["#FFFFFF", "#E0C2AA"], ink: "#6B5446" },
};

export const gemKindOf = (range: string[]): GemKind =>
  range.length > 1 ? "silver-bronze" : range[0] === "S" ? "diamond" : range[0] === "A" ? "gold" : range[0] === "B" ? "silver" : "bronze";

// 뾰족한 위아래 육각형 (viewBox 0 0 100 112, 아래 12는 바닥 그림자 자리)
const V = [[50, 3], [91, 26], [91, 74], [50, 97], [9, 74], [9, 26]];
const C = [50, 50];
const inner = V.map(([x, y]) => [C[0] + (x - C[0]) * 0.62, C[1] + (y - C[1]) * 0.62]);
const pts = (a: number[][]) => a.map((p) => p.join(",")).join(" ");

export function GemBadge({ label, kind, size = 56, title }: { label: string; kind: GemKind; size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  const p = PALETTE[kind];
  const multi = label.length > 1; // "B~C"처럼 긴 글자는 동전을 키우고 글자를 줄인다
  const top = kind === "diamond"; // 12-04: 최고 등급(S)은 후광·안쪽 브릴리언트 컷·반짝이 별·빛 지나감·동전 테두리 링을 더한다 (색은 확정 팔레트 그대로)
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 100 112" role="img" aria-label={title ?? `등급 ${label}`} className="shrink-0 overflow-visible">
      <defs>
        <linearGradient id={`t${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.top[0]} /><stop offset="1" stopColor={p.top[1]} /></linearGradient>
        <linearGradient id={`c${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#EEF1F5" /></linearGradient>
        <filter id={`b${id}`} x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="2.2" /></filter>
        <filter id={`s${id}`} x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.2" floodColor="#000" floodOpacity="0.22" /></filter>
        {top && <>
          <radialGradient id={`h${id}`} cx="50%" cy="45%" r="50%"><stop offset="0.45" stopColor="#9FD3F2" stopOpacity="0.55" /><stop offset="0.75" stopColor="#D8D4FA" stopOpacity="0.25" /><stop offset="1" stopColor="#D8D4FA" stopOpacity="0" /></radialGradient>
          <linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8CC8EE" /><stop offset="0.5" stopColor="#FFFFFF" /><stop offset="1" stopColor="#C9C3F5" /></linearGradient>
          <linearGradient id={`w${id}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FFFFFF" stopOpacity="0" /><stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.85" /><stop offset="1" stopColor="#FFFFFF" stopOpacity="0" /></linearGradient>
          <clipPath id={`k${id}`}><polygon points={pts(V)} /></clipPath>
        </>}
      </defs>
      {/* S: 뒤쪽 후광 */}
      {top && <circle cx="50" cy="50" r="58" fill={`url(#h${id})`} className="gem-halo" />}
      {/* 바닥 그림자 */}
      <ellipse cx="50" cy="106" rx="27" ry="3.6" fill="#000" opacity="0.16" filter={`url(#b${id})`} />
      {/* 바깥 면 6개 */}
      {V.map((v, i) => {
        const w = V[(i + 1) % 6];
        return <polygon key={i} points={pts([C, v, w])} fill={p.facets[i]} />;
      })}
      {/* 안쪽 윗면 + 모서리 반사 */}
      <polygon points={pts(inner)} fill={`url(#t${id})`} opacity="0.9" />
      {/* S: 안쪽 브릴리언트 컷 (안쪽 면 6개를 밝고 어둡게 번갈아) */}
      {top && inner.map((v, i) => {
        const w = inner[(i + 1) % 6];
        return <polygon key={`i${i}`} points={pts([C, v, w])} fill={i % 2 ? "#FFFFFF" : "#8CC8EE"} opacity={i % 2 ? 0.45 : 0.18} />;
      })}
      {/* S: 비스듬히 지나가는 빛 */}
      {top && <g clipPath={`url(#k${id})`}><g className="gem-sweep"><rect x="-40" y="-10" width="26" height="130" fill={`url(#w${id})`} transform="rotate(20 50 50)" /></g></g>}
      <polyline points={pts([V[5], V[0], V[1]])} fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.6" strokeLinejoin="round" />
      <polygon points={pts(V)} fill="none" stroke="#000" strokeOpacity="0.08" strokeWidth="1" strokeLinejoin="round" />
      {/* 가운데 흰 동전 + 글자 */}
      {top && <circle cx="50" cy="50" r={(multi ? 25 : 20) + 2.4} fill={`url(#r${id})`} />}
      <circle cx="50" cy="50" r={multi ? 25 : 20} fill={`url(#c${id})`} filter={`url(#s${id})`} />
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fill={p.ink}
        fontFamily="var(--font-noto), 'Noto Sans KR', system-ui, sans-serif" fontWeight={900} fontSize={multi ? 15 : 24} letterSpacing={multi ? -0.5 : 0}>
        {label}
      </text>
      {/* S: 반짝이 별 (네 갈래) */}
      {top && [[88, 12, 7], [10, 34, 4.5], [84, 86, 4]].map(([x, y, r], i) => (
        <path key={`st${i}`} className="gem-twinkle" style={{ animationDelay: `${i * 0.6}s`, transformOrigin: `${x}px ${y}px` }}
          d={`M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z`} fill="#FFFFFF" stroke="#9FD3F2" strokeWidth="0.6" />
      ))}
    </svg>
  );
}
