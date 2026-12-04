// 등급 기준과 카드 색 (12-04) — 기준은 lib/tools/gradeRule.ts와 같게 유지한다
// 하자 단계: Gentle(가벼운 사용감) / Moderate(중간 하자) / Fair(큰 하자: 찢어짐·구멍·수선·얼룩 등)
export const GRADE_GUIDE: { g: string; name: string; color: string; medal: string; rule: string }[] = [
  { g: "S", name: "Mint", color: "다이아", medal: "medal-diamond", rule: "하자 없음" },
  { g: "A", name: "Excellent", color: "금", medal: "medal-gold", rule: "가벼운 사용감 1~2곳" },
  { g: "B", name: "Good", color: "은", medal: "medal-silver", rule: "중간 하자 1~3곳, 또는 가벼운 사용감 3곳 이상 · 강한 페이딩(Hard Faded)은 최고 B" },
  { g: "C", name: "Fair", color: "동", medal: "medal-bronze", rule: "큰 하자(찢어짐·구멍·수선 등) 1곳 이상, 또는 중간 하자 4곳 이상" },
  { g: "B~C", name: "확정 전", color: "은동", medal: "medal-silver-bronze", rule: "사진으로 확인 못 한 부위가 있어 범위로 표시 · 체크리스트나 사진 추가로 확정" },
];

export function GradeGuide({ compact = false }: { compact?: boolean }) {
  return (
    <ul className={`flex flex-col ${compact ? "gap-xs" : "gap-sm"}`}>
      {GRADE_GUIDE.map((x) => (
        <li key={x.g} className="flex items-start gap-sm">
          <span className={`medal ${x.medal} min-w-[44px] h-[32px] px-xs rounded-[8px] inline-flex items-center justify-center shrink-0`}>
            <span className="medal-emboss relative text-label-lg font-bold leading-none">{x.g}</span>
          </span>
          <span className="flex flex-col min-w-0">
            <span className="text-label-md font-bold">{x.name} <span className="text-on-surface-variant">· {x.color}</span></span>
            <span className="text-label-sm font-bold text-on-surface-variant leading-snug">{x.rule}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
