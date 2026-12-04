// 등급 기준과 카드 색 (12-04) — 기준은 lib/tools/gradeRule.ts와 같게 유지한다
// 하자 단계: Gentle(가벼운 사용감) / Moderate(중간 하자) / Fair(큰 하자: 찢어짐·구멍·수선·얼룩 등)
import { GemBadge, gemKindOf } from "./GemBadge";

export const GRADE_GUIDE: { g: string; name: string; color: string; medal: string; rule: string }[] = [
  { g: "S", name: "Mint", color: "다이아", medal: "medal-diamond", rule: "하자 없음" },
  { g: "A", name: "Excellent", color: "금", medal: "medal-gold", rule: "가벼운 사용감 1~2곳" },
  { g: "B", name: "Good", color: "은", medal: "medal-silver", rule: "중간 하자 1~3곳, 또는 가벼운 사용감 3곳 이상 · 강한 페이딩(Hard Faded)은 최고 B" },
  { g: "C", name: "Fair", color: "동", medal: "medal-bronze", rule: "큰 하자(찢어짐·구멍·수선 등) 1곳 이상, 또는 중간 하자 4곳 이상" },
];

export function GradeGuide({ compact = false }: { compact?: boolean }) {
  return (
    <ul className={`flex flex-col ${compact ? "gap-xs" : "gap-sm"}`}>
      {GRADE_GUIDE.map((x) => (
        <li key={x.g} className="flex items-center gap-sm">
          <GemBadge label={x.g} kind={gemKindOf(x.g.split("~"))} size={36} />
          <span className="flex flex-col min-w-0">
            {/* 12-04: 색 이름(다이아·금·은·동)은 메달 색으로 보이니 글로는 빼고, 자간을 조금 넓혀 읽기 쉽게 */}
            <span className="text-label-md font-bold tracking-[0.02em]">{x.name}</span>
            <span className="text-label-sm font-normal text-on-surface-variant leading-relaxed tracking-[0.02em]">{x.rule}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
