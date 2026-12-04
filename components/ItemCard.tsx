"use client";
// 아이템 카드: 정면 사진 + 등급·컨디션·판매 수·연대 (12-04: 픽셀 효과는 일단 뺌. 그림 코드는 pixelArt.ts에 남아 있음)
// - 카드 틀 색 = 컨디션 등급 (S 다이아 / A 금 / B 은 / C 동 / 범위는 확정 전)
import { useRef, useState } from "react";
import { Calendar, Columns2, Download, RotateCcw, Sparkles } from "lucide-react";
import type { Photo } from "./UploadScreen";

export type SpriteKind = "jeans" | "tee" | "hoodie" | "jacket" | "bag" | "shoes";

/** 등급별 카드 틀 색 (다이아·금·은·동). 범위(B~C 등)는 확정 전 색 */
const FRAME: Record<string, { frame: string; glow: string; text: string; stops: string[] }> = {
  // ⚠ S 등급 색·반짝임은 확정 (12-04 판매자 요청: 다시 바꾸지 않기). 빛줄기(card-shine)도 S에는 넣지 않는다
  S: { frame: "rarity-diamond", glow: "rgba(64,150,220,0.5)", text: "#0B2A45", stops: ["#F7FCFF", "#BFE6FA", "#8CC8EE", "#D8D4FA"] }, // 12-04: S = 다이아몬드 (하늘색·보랏빛)
  A: { frame: "medal-gold", glow: "rgba(217,155,38,0.35)", text: "#422800", stops: ["#FFF8DC", "#F4D078", "#D99B26"] },
  B: { frame: "medal-silver", glow: "rgba(71,85,105,0.3)", text: "#1E2430", stops: ["#FFFFFF", "#E2E6EC", "#AEB6C4"] },
  C: { frame: "medal-bronze", glow: "rgba(120,53,15,0.3)", text: "#3B1C0A", stops: ["#FCE4D6", "#DFA074", "#A96033"] },
  R: { frame: "medal-silver-bronze", glow: "rgba(90,72,60,0.3)", text: "#271C16", stops: ["#FFFFFF", "#D4DAE3", "#DFA074"] },
};
export const CONDITION: Record<string, string> = { S: "Mint", A: "Excellent", B: "Good", C: "Fair" };


export function spriteKindOf(type: string, line: string): SpriteKind {
  const t = (line || "").toLowerCase();
  if (type === "bottom") return "jeans";
  if (type === "bag") return "bag";
  if (type === "shoes") return "shoes";
  if (type === "outer") return /후드|hood|파카|parka/.test(t) ? "hoodie" : "jacket";
  if (/후드|hood|스웨트|sweat|맨투맨|crew/.test(t)) return "hoodie";
  return "tee";
}

export interface CardBack { brand?: string; model?: string; brandNote?: string; features?: string[]; facts?: { k: string; v: string }[] }

export function ItemCard({ photos, frontPhoto, title, subtitle, grade, fadeTag, stats, typeLabel, kind, back }: {
  photos: Photo[]; frontPhoto?: number | null; title: string; subtitle: string; grade: { value: string; range: string[] }; fadeTag: string | null;
  stats: { condition: string; year: string; yearSub: string }; // 12-04: Sales(장부 거래 수) 칸 삭제
  typeLabel: string; kind?: SpriteKind; // kind: 예전 픽셀 그림용 (지금은 안 씀)
  back?: CardBack; // 12-04: 카드 뒷면 (브랜드 소개·옷의 특징)
}) {
  const [flipped, setFlipped] = useState(false);
  const [spread, setSpread] = useState(false); // 펼쳐 보기(앞뒤 나란히) / 카드로 보기(뒤집기)
  // 정면 사진: 서버가 고른 번호(lib/inspectFlow.ts frontPhotoOf: '앞'·'옆' 칸 → AI 선택 → 디테일 칸이 아닌 첫 사진)
  const front = photos.find((p) => p.slot === "앞" || p.slot === "옆") ?? (frontPhoto ? photos[frontPhoto - 1] : undefined) ?? photos[0];
  const isRange = grade.range.length > 1;
  const r = FRAME[isRange ? "R" : grade.value] ?? FRAME.B;
  const badge = isRange ? `등급 ${grade.range.join("~")} · 확정 전` : `Grade ${grade.value} · ${CONDITION[grade.value] ?? ""}`;

  // 카드 이미지 저장 (정면 사진)
  // 12-04: 화면에 보이는 카드를 그대로 찍어서 저장 — 앞면·뒷면을 나란히 한 장에 (html-to-image)
  //   뒤집힌 상태의 뒷면은 찍을 수 없어서 잠깐 '펼쳐 보기'로 바꿨다가 찍고 원래대로 돌린다. 버튼 줄은 빼고 찍는다
  const frontRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLElement>(null);
  const [saving, setSaving] = useState(false);
  async function save() {
    if (saving) return;
    setSaving(true);
    const prev = { spread, flipped };
    try {
      setSpread(true); setFlipped(false);
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      await new Promise((res) => setTimeout(res, 150)); // 사진·글꼴이 다시 그려질 시간
      // 뒷면 높이를 앞면과 같게 맞춰서 찍는다
      if (frontRef.current && backRef.current) backRef.current.style.minHeight = `${frontRef.current.offsetHeight}px`;
      const { toPng } = await import("html-to-image");
      const opt = { pixelRatio: 2, cacheBust: true, filter: (n: Node) => !(n instanceof HTMLElement && n.dataset.captureSkip) };
      const shots: HTMLImageElement[] = [];
      for (const el of [frontRef.current, backRef.current]) {
        if (!el) continue;
        const img = new Image(); img.src = await toPng(el, opt); await img.decode(); shots.push(img);
      }
      if (!shots.length) throw new Error("카드를 찾지 못했어요");
      const gap = 48, pad = 48;
      const W = shots.reduce((w, im) => w + im.naturalWidth, 0) + gap * (shots.length - 1) + pad * 2;
      const H = Math.max(...shots.map((im) => im.naturalHeight)) + pad * 2;
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const g = c.getContext("2d")!;
      g.fillStyle = "#F4F6F1"; g.fillRect(0, 0, W, H);
      let x = pad;
      for (const im of shots) { g.drawImage(im, x, pad); x += im.naturalWidth + gap; }
      const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `2ndlook_${title.replace(/\s+/g, "_")}.png`; a.click();
    } catch (e) {
      console.warn("[카드 저장] 화면 그대로 저장 실패 → 간단한 카드로 저장", e);
      await saveSimple();
    } finally {
      if (backRef.current) backRef.current.style.minHeight = "";
      setSpread(prev.spread); setFlipped(prev.flipped); setSaving(false);
    }
  }

  // 예비: 캔버스에 직접 그리는 간단한 카드 (html-to-image가 없거나 실패할 때)
  async function saveSimple() {
    const W = 600, H = 860, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    const bg = g.createLinearGradient(0, 0, W, H); r.stops.forEach((col, i, a) => bg.addColorStop(i / (a.length - 1), col));
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const slot = g.createRadialGradient(300, 280, 40, 300, 300, 330); slot.addColorStop(0, "#FBF6EA"); slot.addColorStop(1, "#E4D6B6");
    g.fillStyle = slot; g.fillRect(40, 40, 520, 520);
    if (front) {
      // 정면 사진을 자르지 않고 칸 안에 통째로 (세로로 긴 바지 사진도 허리~밑단이 다 보이게)
      const img = new Image(); img.src = front.url; await img.decode();
      const k = Math.min(512 / img.naturalWidth, 512 / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      g.fillStyle = "#FFFFFF"; g.fillRect(44, 44, 512, 512);
      g.drawImage(img, 44 + (512 - w) / 2, 44 + (512 - h) / 2, w, h);
    }
    g.fillStyle = r.text;
    g.font = "bold 22px 'Noto Sans KR', sans-serif"; g.fillText(`${typeLabel} · ${badge}`, 44, 600);
    g.font = "bold 34px 'Noto Sans KR', sans-serif"; g.fillText(title.slice(0, 22), 44, 646);
    g.font = "bold 20px 'Noto Sans KR', sans-serif"; g.fillText(subtitle.slice(0, 40), 44, 676);
    g.font = "bold 64px 'Noto Sans KR', sans-serif"; g.textAlign = "right"; g.fillText(grade.range.join("~"), 556, 660); g.textAlign = "left";
    g.font = "bold 24px 'Noto Sans KR', sans-serif";
    [["Condition", stats.condition], ["Year", `${stats.year} ${stats.yearSub}`]].forEach(([k, v], i) => {
      g.fillText(k, 44, 724 + i * 40); g.fillText(String(v), 230, 724 + i * 40);
    });
    g.font = "bold 18px 'Noto Sans KR', sans-serif"; g.globalAlpha = 0.7; g.fillText("2ndLook · 세컨룩 검수", 44, 840); g.globalAlpha = 1;
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `2ndlook_${title.replace(/\s+/g, "_")}.png`; a.click();
  }

  const faceCls = `card-face medal ${r.frame === "rarity-diamond" ? "" : "card-shine card-flow"} ${r.frame} rounded-lg p-md flex flex-col gap-md`;
  const btnCls = "min-h-[36px] px-sm rounded-[8px] bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs";
  const viewBtns = (
    <>
      {!spread && (
        <button type="button" onClick={() => setFlipped((f) => !f)} aria-pressed={flipped} className={btnCls} style={{ color: r.text }}>
          <RotateCcw className="w-3.5 h-3.5" aria-hidden />{flipped ? "앞면 보기" : "뒷면 보기"}
        </button>
      )}
      <button type="button" onClick={() => { setSpread((v) => !v); setFlipped(false); }} aria-pressed={spread} className={btnCls} style={{ color: r.text }}>
        <Columns2 className="w-3.5 h-3.5" aria-hidden />{spread ? "카드로 보기" : "펼쳐 보기"}
      </button>
    </>
  );
  const frontFace = (
    <article ref={frontRef as any} className={`${spread ? "" : "flip-face"} ${faceCls}`} style={{ boxShadow: `0 12px 32px ${r.glow}` }} aria-hidden={!spread && flipped}>
      <div className="relative flex items-center justify-between gap-sm">
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs" style={{ color: r.text }}>
          {badge}
        </span>
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold" style={{ color: r.text }}>{typeLabel}</span>
      </div>

      {/* 12-04: 사진 테두리 — 양각(볼록 튀어나온 액자) + 음영(사진은 안쪽으로 살짝 들어간 느낌)
           액자: 위·왼쪽은 밝게, 아래·오른쪽은 어둡게 / 사진: 안쪽 그림자를 사진 위에 덮어 깊이감
           사진이 정사각형이 아니면 남는 칸을 같은 사진을 흐리게 깔아 채운다 */}
      <div className="relative rounded-[18px] p-[6px] bg-gradient-to-br from-white/70 via-white/25 to-black/10 shadow-[inset_2px_2px_2px_rgba(255,255,255,0.9),inset_-2px_-2px_3px_rgba(0,0,0,0.18),0_10px_22px_rgba(26,29,35,0.18),0_2px_4px_rgba(26,29,35,0.12)]">
        <div className="relative aspect-square w-full rounded-[13px] overflow-hidden bg-white/40">
          {front
            ? <>
                <img src={front.url} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-60" />
                <img src={front.url} alt={`${typeLabel} 앞모습`} className="relative w-full h-full object-contain" />
              </>
            : <div className="w-full h-full flex items-center justify-center text-label-md font-bold text-on-surface-variant">사진 없음</div>}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[13px] shadow-[inset_0_3px_8px_rgba(0,0,0,0.28),inset_0_-1px_2px_rgba(255,255,255,0.45)]" />
        </div>
      </div>

      <div className="relative flex items-center justify-between gap-sm">
        <div className="min-w-0 flex flex-col">
          <p className="text-headline-md font-bold truncate" style={{ color: r.text }}>{title}</p>
          {subtitle && <p className="text-label-sm font-bold opacity-75 truncate" style={{ color: r.text }}>{subtitle}</p>}
        </div>
        <span className={`medal ${r.frame === "rarity-diamond" ? "medal-diamond" : r.frame} min-w-[60px] h-[52px] px-sm rounded-md inline-flex items-center justify-center shrink-0`}>
          <span className="medal-emboss relative text-headline-lg font-bold leading-none">{grade.range.join("~")}</span>
        </span>
      </div>

      <div className="relative grid grid-cols-2 gap-xs">
        {[
          { k: "Condition", v: stats.condition, sub: `Grade ${grade.range.join("~")}`, icon: <Sparkles className="w-3 h-3" aria-hidden /> },
          { k: "Year", v: stats.year, sub: stats.yearSub, icon: <Calendar className="w-3 h-3" aria-hidden /> },
        ].map((s) => (
          <div key={s.k} className="rounded-[8px] bg-white/65 px-sm py-xs flex flex-col gap-xs min-w-0" style={{ color: r.text }}>
            <span className="text-[11px] font-bold opacity-80 inline-flex items-center gap-xs">{s.icon}{s.k}</span>
            <span className="text-title-md font-bold tabular-nums leading-none">{s.v}</span>
            <span className="text-[11px] font-bold opacity-70 truncate">{s.sub}</span>
          </div>
        ))}
      </div>

      <div className="relative flex items-center gap-xs flex-wrap" data-capture-skip="1">
        <button type="button" onClick={save} disabled={!front || saving} className="min-h-[36px] px-sm rounded-[8px] bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs disabled:opacity-50" style={{ color: r.text }}>
          <Download className="w-3.5 h-3.5" aria-hidden />{saving ? "저장 중…" : "카드 저장"}
        </button>
        {viewBtns}
      </div>
    </article>
  );
  const backFace = (
    <article ref={backRef as any} className={`${spread ? "min-h-[420px]" : "flip-face flip-back"} ${faceCls}`} style={{ boxShadow: `0 12px 32px ${r.glow}` }} aria-hidden={!spread && !flipped}>
      <div className="relative flex items-center justify-between gap-sm">
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold" style={{ color: r.text }}>{badge}</span>
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold" style={{ color: r.text }}>{typeLabel}</span>
      </div>
      <div className="relative flex-1 rounded-[14px] bg-white/55 p-md flex flex-col gap-md overflow-auto" style={{ color: r.text }}>
        <div className="flex flex-col gap-xs">
          <span className="text-[11px] font-bold opacity-70">BRAND</span>
          <p className="text-headline-md font-bold leading-tight">{back?.brand || title}</p>
          {back?.model && <p className="text-body-md font-bold opacity-80">{back.model}</p>}
          {back?.brandNote && <p className="text-body-sm font-bold opacity-85 leading-relaxed">{back.brandNote}</p>}
        </div>
        {!!back?.features?.length && (
          <div className="flex flex-col gap-xs">
            <span className="text-[11px] font-bold opacity-70">FEATURES</span>
            <div className="flex flex-wrap gap-xs">
              {back.features.map((f) => <span key={f} className="px-sm py-xs rounded-full bg-white/80 text-label-sm font-bold">{f}</span>)}
            </div>
          </div>
        )}
        {!!back?.facts?.length && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-body-sm font-bold">
            {back.facts.flatMap((f) => [<dt key={`k${f.k}`} className="opacity-70">{f.k}</dt>, <dd key={`v${f.k}`} className="truncate">{f.v}</dd>])}
          </dl>
        )}
      </div>
      <div className="relative flex items-center gap-xs flex-wrap" data-capture-skip="1">
        {viewBtns}
      </div>
    </article>
  );
  return spread ? (
    // 펼쳐 보기: 앞면 아래에 뒷면을 이어서
    <div className="item-card-pop flex flex-col gap-md">{frontFace}{backFace}</div>
  ) : (
    // 12-04: 뒤집히는 카드 — 앞면(사진·등급) / 뒷면(브랜드 소개·옷의 특징)
    <div className="flip-scene item-card-pop">
      <div className={`flip-inner ${flipped ? "is-flipped" : ""}`}>{frontFace}{backFace}</div>
    </div>
  );
}
