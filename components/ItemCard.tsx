"use client";
// 아이템 카드: 옷 종류별 16비트 픽셀 스프라이트(public/items)에 사진의 대표 색을 입혀 레트로 게임 아이템처럼 보여준다
// - 사진을 그대로 변환하지 않는다 (배경·구도에 따라 모양이 무너짐) → 항상 바지는 바지로 보인다
// - 대표 색: 사진 가운데 영역의 중앙값 / 페이딩: 밝고 흐리게 (그림은 pixelArt.ts)
// - 카드 틀 색 = 컨디션 등급 (S·A 금 / B 은 / C 동 / 범위는 확정 전)
import { useEffect, useRef, useState } from "react";
import { Calendar, CheckCircle2, Download, Image as ImageIcon, Sparkles } from "lucide-react";
import type { Photo } from "./UploadScreen";
import { N, renderPixel, type SpriteKind } from "./pixelArt";

/** 등급별 카드 틀 색 (금·은·동 메달). 범위(B~C 등)는 확정 전 색 */
const FRAME: Record<string, { frame: string; glow: string; text: string; stops: string[] }> = {
  S: { frame: "rarity-legend", glow: "rgba(217,155,38,0.55)", text: "#422800", stops: ["#FFF8DC", "#F4D078", "#D99B26"] },
  A: { frame: "medal-gold", glow: "rgba(217,155,38,0.35)", text: "#422800", stops: ["#FFF8DC", "#F4D078", "#D99B26"] },
  B: { frame: "medal-silver", glow: "rgba(71,85,105,0.3)", text: "#1E2430", stops: ["#FFFFFF", "#E2E6EC", "#AEB6C4"] },
  C: { frame: "medal-bronze", glow: "rgba(120,53,15,0.3)", text: "#3B1C0A", stops: ["#FCE4D6", "#DFA074", "#A96033"] },
  R: { frame: "medal-silver-bronze", glow: "rgba(90,72,60,0.3)", text: "#271C16", stops: ["#FFFFFF", "#D4DAE3", "#DFA074"] },
};
export const CONDITION: Record<string, string> = { S: "Mint", A: "Excellent", B: "Good", C: "Fair" };

type RGB = [number, number, number];
export type { SpriteKind };

export function spriteKindOf(type: string, line: string): SpriteKind {
  const t = (line || "").toLowerCase();
  if (type === "bottom") return "jeans";
  if (type === "bag") return "bag";
  if (type === "shoes") return "shoes";
  if (type === "outer") return /후드|hood|파카|parka/.test(t) ? "hoodie" : "jacket";
  if (/후드|hood|스웨트|sweat|맨투맨|crew/.test(t)) return "hoodie";
  return "tee";
}

/** 사진 가운데 영역의 대표 색 (채널별 중앙값, 아주 밝거나 어두운 칸 제외) */
async function mainColor(url: string): Promise<RGB | null> {
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = 48; c.height = 48;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const w = img.naturalWidth, h = img.naturalHeight;
    g.drawImage(img, w * 0.3, h * 0.3, w * 0.4, h * 0.4, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data; const rs: number[] = [], gs: number[] = [], bs: number[] = [];
    for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; if (l > 25 && l < 235) { rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]); } }
    if (rs.length < 20) return null;
    const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
    return [med(rs), med(gs), med(bs)];
  } catch { return null; }
}

export function ItemCard({ photos, frontPhoto, title, subtitle, grade, fadeTag, stats, typeLabel, kind }: {
  photos: Photo[]; frontPhoto?: number | null; title: string; subtitle: string; grade: { value: string; range: string[] }; fadeTag: string | null;
  stats: { condition: string; sales: string; salesSub: string; year: string; yearSub: string };
  typeLabel: string; kind: SpriteKind;
}) {
  // 정면 사진: 서버가 고른 번호(lib/inspectFlow.ts frontPhotoOf: '앞'·'옆' 칸 → AI 선택 → 디테일 칸이 아닌 첫 사진)
  const front = photos.find((p) => p.slot === "앞" || p.slot === "옆") ?? (frontPhoto ? photos[frontPhoto - 1] : undefined) ?? photos[0];
  const [base, setBase] = useState<RGB | null>(null);
  const [original, setOriginal] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const isRange = grade.range.length > 1;
  const r = FRAME[isRange ? "R" : grade.value] ?? FRAME.B;
  const badge = isRange ? `등급 ${grade.range.join("~")} · 확정 전` : `Grade ${grade.value} · ${CONDITION[grade.value] ?? ""}`;

  useEffect(() => { let on = true; if (front) mainColor(front.url).then((c) => on && setBase(c)); return () => { on = false; }; }, [front?.url]);
  const [sprite, setSprite] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let on = true;
    renderPixel(kind, base, fadeTag).then((c) => on && setSprite(c)).catch(() => on && setSprite(null));
    return () => { on = false; };
  }, [kind, base, fadeTag]);
  useEffect(() => {
    const c = view.current; if (!c || !sprite) return;
    const g = c.getContext("2d")!; g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height); g.drawImage(sprite, 0, 0, c.width, c.height);
  }, [sprite, original]);

  // 카드 이미지 저장: 픽셀(게임 아이템) / 원본(정면 사진) 두 가지
  async function save(art: "pixel" | "photo") {
    const W = 600, H = 860, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    const bg = g.createLinearGradient(0, 0, W, H); r.stops.forEach((col, i, a) => bg.addColorStop(i / (a.length - 1), col));
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const slot = g.createRadialGradient(300, 280, 40, 300, 300, 330); slot.addColorStop(0, "#FBF6EA"); slot.addColorStop(1, "#E4D6B6");
    g.fillStyle = slot; g.fillRect(40, 40, 520, 520);
    if (art === "photo" && front) {
      // 정면 사진을 자르지 않고 칸 안에 통째로 (세로로 긴 바지 사진도 허리~밑단이 다 보이게)
      const img = new Image(); img.src = front.url; await img.decode();
      const k = Math.min(512 / img.naturalWidth, 512 / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      g.fillStyle = "#FFFFFF"; g.fillRect(44, 44, 512, 512);
      g.drawImage(img, 44 + (512 - w) / 2, 44 + (512 - h) / 2, w, h);
    } else if (sprite) { g.imageSmoothingEnabled = false; g.drawImage(sprite, 44, 44, 512, 512); g.imageSmoothingEnabled = true; }
    g.fillStyle = r.text;
    g.font = "bold 22px 'Noto Sans KR', sans-serif"; g.fillText(`${typeLabel} · ${badge}`, 44, 600);
    g.font = "bold 34px 'Noto Sans KR', sans-serif"; g.fillText(title.slice(0, 22), 44, 646);
    g.font = "bold 20px 'Noto Sans KR', sans-serif"; g.fillText(subtitle.slice(0, 40), 44, 676);
    g.font = "bold 64px 'Noto Sans KR', sans-serif"; g.textAlign = "right"; g.fillText(grade.range.join("~"), 556, 660); g.textAlign = "left";
    g.font = "bold 24px 'Noto Sans KR', sans-serif";
    [["Condition", stats.condition], ["Sales", `${stats.sales} · ${stats.salesSub}`], ["Year", `${stats.year} ${stats.yearSub}`]].forEach(([k, v], i) => {
      g.fillText(k, 44, 724 + i * 40); g.fillText(String(v), 230, 724 + i * 40);
    });
    g.font = "bold 18px 'Noto Sans KR', sans-serif"; g.globalAlpha = 0.7; g.fillText("2ndLook · 세컨룩 검수", 44, 840); g.globalAlpha = 1;
    const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `2ndlook_${title.replace(/\s+/g, "_")}_${art === "photo" ? "원본" : "픽셀"}.png`; a.click();
  }

  return (
    <article className={`item-card-pop medal ${r.frame} rounded-lg p-md flex flex-col gap-md`} style={{ boxShadow: `0 12px 32px ${r.glow}` }}>
      <div className="relative flex items-center justify-between gap-sm">
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs" style={{ color: r.text }}>
          {badge}
        </span>
        <span className="px-sm py-xs rounded-full bg-white/70 text-label-sm font-bold" style={{ color: r.text }}>{typeLabel}</span>
      </div>

      <div className="relative aspect-square w-full rounded-md overflow-hidden item-slot border-4 border-white/70">
        {original && front
          ? <img src={front.url} alt="앞모습 원본" className="w-full h-full object-contain bg-white" />
          : <canvas ref={view} width={N * 12} height={N * 12} className="relative w-full h-full [image-rendering:pixelated] item-bob" aria-label={`${typeLabel} 픽셀 아이템`} />}
        {fadeTag && (
          <span className="absolute top-sm left-sm px-sm py-xs rounded-[6px] bg-black/55 text-white text-label-sm font-bold inline-flex items-center gap-xs">
            <Sparkles className="w-3 h-3" aria-hidden />{fadeTag}
          </span>
        )}
      </div>

      <div className="relative flex items-center justify-between gap-sm">
        <div className="min-w-0 flex flex-col">
          <p className="text-headline-md font-bold truncate" style={{ color: r.text }}>{title}</p>
          {subtitle && <p className="text-label-sm font-bold opacity-75 truncate" style={{ color: r.text }}>{subtitle}</p>}
        </div>
        <span className={`medal ${r.frame === "rarity-legend" ? "medal-gold" : r.frame} min-w-[60px] h-[52px] px-sm rounded-md inline-flex items-center justify-center shrink-0`}>
          <span className="medal-emboss relative text-headline-lg font-bold leading-none">{grade.range.join("~")}</span>
        </span>
      </div>

      <div className="relative grid grid-cols-3 gap-xs">
        {[
          { k: "Condition", v: stats.condition, sub: `Grade ${grade.range.join("~")}`, icon: <Sparkles className="w-3 h-3" aria-hidden /> },
          { k: "Sales", v: stats.sales, sub: stats.salesSub, icon: <CheckCircle2 className="w-3 h-3" aria-hidden /> },
          { k: "Year", v: stats.year, sub: stats.yearSub, icon: <Calendar className="w-3 h-3" aria-hidden /> },
        ].map((s) => (
          <div key={s.k} className="rounded-[8px] bg-white/65 px-sm py-xs flex flex-col gap-xs min-w-0" style={{ color: r.text }}>
            <span className="text-[11px] font-bold opacity-80 inline-flex items-center gap-xs">{s.icon}{s.k}</span>
            <span className="text-title-md font-bold tabular-nums leading-none">{s.v}</span>
            <span className="text-[11px] font-bold opacity-70 truncate">{s.sub}</span>
          </div>
        ))}
      </div>

      <div className="relative flex items-center gap-xs flex-wrap">
        {front && (
          <button type="button" onClick={() => setOriginal((v) => !v)} className="min-h-[36px] px-sm rounded-[8px] bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs" style={{ color: r.text }}>
            <ImageIcon className="w-3.5 h-3.5" aria-hidden />{original ? "픽셀 보기" : "원본 보기"}
          </button>
        )}
        <button type="button" onClick={() => save("pixel")} className="min-h-[36px] px-sm rounded-[8px] bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs" style={{ color: r.text }}>
          <Download className="w-3.5 h-3.5" aria-hidden />픽셀 카드 저장
        </button>
        {front && (
          <button type="button" onClick={() => save("photo")} className="min-h-[36px] px-sm rounded-[8px] bg-white/70 text-label-sm font-bold inline-flex items-center gap-xs" style={{ color: r.text }}>
            <Download className="w-3.5 h-3.5" aria-hidden />원본 카드 저장
          </button>
        )}
      </div>
    </article>
  );
}
