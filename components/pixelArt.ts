// 아이템 픽셀 스프라이트: public/items/{종류}.png (Gemini로 만든 베이스 샘플을 픽셀 격자에 맞춰 정리한 것)
// - {종류}_mask.png 의 흰 칸 = 원단 칸. 사진의 대표 색을 입히되 원래 명암(밝기 비율)은 그대로 둔다
// - 단추·지퍼·끈·밑창·카라 같은 디테일은 원래 색 유지
export type SpriteKind = "jeans" | "tee" | "hoodie" | "jacket" | "bag" | "shoes";
export type RGB = [number, number, number];

export const N = 44; // 출력 캔버스 한 변(픽셀 칸). 가장 큰 스프라이트가 36칸이라 여백 포함
/** 베이스 샘플의 원단 대표 색 (색 입힐 때 명암 기준) */
const BASE: Record<SpriteKind, RGB> = {
  jeans: [64, 110, 159], hoodie: [128, 132, 136], tee: [186, 195, 202], jacket: [152, 94, 48], bag: [142, 72, 36], shoes: [73, 80, 88],
};
export const FADE: Record<string, number> = { "Light Faded": 0.12, "Faded": 0.24, "Hard Faded": 0.38 };

const clamp = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
const mix = (a: RGB, b: RGB, t: number): RGB => [clamp(a[0] + (b[0] - a[0]) * t), clamp(a[1] + (b[1] - a[1]) * t), clamp(a[2] + (b[2] - a[2]) * t)];

type Loaded = { w: number; h: number; px: Uint8ClampedArray; mask: Uint8ClampedArray };
const cache = new Map<SpriteKind, Promise<Loaded>>();
async function pixels(url: string) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(img, 0, 0);
  return { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
}
function load(kind: SpriteKind): Promise<Loaded> {
  let p = cache.get(kind);
  if (!p) {
    p = Promise.all([pixels(`/items/${kind}.png`), pixels(`/items/${kind}_mask.png`)]).then(([s, m]) => ({ w: s.w, h: s.h, px: s.data, mask: m.data }));
    p.catch(() => cache.delete(kind)); // 실패하면 다음에 다시 시도
    cache.set(kind, p);
  }
  return p;
}

/** 스프라이트 + 사진 색 + 페이딩 → N×N 캔버스 (화면에서는 pixelated로 키워서 보여준다) */
export async function renderPixel(kind: SpriteKind, color: RGB | null, fade: string | null): Promise<HTMLCanvasElement> {
  const s = await load(kind);
  const f = fade ? FADE[fade] ?? 0 : 0;
  const base = BASE[kind], bl = (base[0] + base[1] + base[2]) / 3;
  // 사진 색은 채도를 살짝 올려 게임 느낌, 너무 어두우면 명암이 안 보여서 바닥값을 둔다
  let target: RGB | null = null;
  if (color) {
    const l0 = (color[0] + color[1] + color[2]) / 3;
    target = color.map((v) => clamp(l0 + (v - l0) * 1.2)) as RGB;
    if (l0 < 40) target = mix(target, [60, 62, 70], 0.4);
  }
  const c = document.createElement("canvas"); c.width = N; c.height = N;
  const g = c.getContext("2d")!; const img = g.createImageData(N, N), o = img.data;
  const ox = Math.floor((N - s.w) / 2), oy = Math.floor((N - s.h) / 2);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const i = (y * s.w + x) * 4; if (!s.px[i + 3]) continue;
    let col: RGB = [s.px[i], s.px[i + 1], s.px[i + 2]];
    if (s.mask[i] > 127) {
      if (target) { const r = (col[0] + col[1] + col[2]) / 3 / bl; col = [clamp(target[0] * r), clamp(target[1] * r), clamp(target[2] * r)]; }
      if (f) { const gr = (col[0] + col[1] + col[2]) / 3; col = mix(mix(col, [gr, gr, gr], f * 0.8), [235, 238, 242], f); }
    }
    const j = ((y + oy) * N + x + ox) * 4; o[j] = col[0]; o[j + 1] = col[1]; o[j + 2] = col[2]; o[j + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
