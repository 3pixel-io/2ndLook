"use client";
// 2ndLook 메인: 업로드 → 진행 → 리포트 (Stitch 디자인 1차 구현, 12-03)
import { useEffect, useRef, useState } from "react";
import { UploadScreen, GUIDE, MAX_PHOTOS, type Category, type Mode, type Photo } from "@/components/UploadScreen";
import { CheckScreen } from "@/components/CheckScreen";
import { ProgressScreen } from "@/components/ProgressScreen";
import { ReportScreen } from "@/components/ReportScreen";

// 사진 줄이기 (12-03 용량 제한 해소): 한 장을 700KB 이하 JPEG로. 10장이어도 7MB 안쪽이라 서버 제한에 안 걸린다
//  - 1600px·품질 0.82부터 시작해, 크면 품질과 크기를 단계적으로 낮춘다
//  - 브라우저가 못 여는 형식(일부 HEIC 등)은 <img>로 한 번 더 시도, 그래도 안 되면 원본 그대로 (서버가 한 장 7MB까지 받음)
const PHOTO_TARGET = 700 * 1024;
async function decode(file: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions); }
  catch {
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return img; }
    finally { URL.revokeObjectURL(url); }
  }
}
async function shrink(file: Blob): Promise<Blob> {
  let src: CanvasImageSource & { width: number; height: number };
  try { src = await decode(file); } catch { return file; }
  const toJpeg = (max: number, q: number) => new Promise<Blob>((r) => {
    const scale = Math.min(1, max / Math.max(src.width, src.height));
    const c = document.createElement("canvas");
    c.width = Math.round(src.width * scale); c.height = Math.round(src.height * scale);
    c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
    c.toBlob((b) => r(b ?? file), "image/jpeg", q);
  });
  let out = file;
  try {
    for (const [max, q] of [[1600, 0.82], [1600, 0.7], [1280, 0.7], [1024, 0.65]] as const) {
      out = await toJpeg(max, q);
      if (out.size <= PHOTO_TARGET) break;
    }
  } finally {
    if ("close" in src && typeof (src as ImageBitmap).close === "function") (src as ImageBitmap).close(); // 큰 원본을 바로 메모리에서 내린다
  }
  return out;
}

// 사진 id: crypto.randomUUID는 https·최신 브라우저에서만 있어서(내부망 http 접속·구형 폰이면 없음) 없으면 대신 만든다
const uid = () => (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
  ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export default function Home() {
  const [step, setStep] = useState<"upload" | "progress" | "check" | "report">("upload");
  const [category, setCategory] = useState<Category>("auto");
  const [productName, setProductName] = useState(""); // 상품명 (선택)
  const [mode, setMode] = useState<Mode>("sell");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [webLoading, setWebLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const latest = useRef<any>(null); // 웹 시세가 늦게 도착했을 때 최신 결과(체크 여부)를 보기 위해
  useEffect(() => { latest.current = data; }, [data]);

  async function addPhotos(files: File[], slot?: string) {
    if (!files.length) return;
    try {
      // 휴대폰 메모리 (12-04 튕김 해결): 한 장씩 차례로 줄이고, 화면에도 원본이 아니라 줄인 사진을 쓴다
      // (원본 1,200만~4,800만 화소 여러 장을 동시에 풀거나 화면에 띄우면 아이폰 사파리가 탭을 다시 불러온다)
      // 줄이기에 실패한 사진은 원본으로 (한 장 실패로 전체가 안 들어가는 일이 없게)
      const shrunk: Photo[] = [];
      for (const f of files) {
        const small = await shrink(f).catch(() => f as Blob);
        shrunk.push({ id: uid(), file: small, url: URL.createObjectURL(small), slot });
      }
      setError("");
      setPhotos((ps) => {
        const rest = slot ? ps.filter((p) => p.slot !== slot) : ps; // 같은 칸이면 교체
        return [...rest, ...shrunk].slice(0, MAX_PHOTOS);
      });
    } catch (e: any) {
      console.error("[addPhotos]", e);
      setError(`사진을 넣지 못했어요: ${e?.message ?? e}. 다른 브라우저(크롬·사파리)로 열어 보세요`);
    }
  }
  const removePhoto = (id: string) => setPhotos((ps) => {
    const gone = ps.find((p) => p.id === id);
    if (gone) URL.revokeObjectURL(gone.url); // 뺀 사진은 메모리에서도 내린다
    return ps.filter((p) => p.id !== id);
  });

  async function loadWeb(pending: any) {
    setWebLoading(true);
    try {
      const res = await fetch("/api/web-price", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pending) });
      const w = await res.json();
      setData((d: any) => d && ({
        ...d,
        sources: { ...d.sources, web: w.web },
        price: d.checked ? d.price : w.price ?? d.price, // 체크로 확정한 뒤면 아래 confirm이 다시 계산
        priceInput: w.priceInput ?? d.priceInput, // 12-03: 팔 때 가격도 웹 시세 기준 → 체크리스트 확정 때 이 입력을 쓴다
        original: d.original && { ...d.original, price: w.price ?? d.original.price },
        warnings: [...d.warnings, ...(w.price?.warnings ?? []).filter((x: string) => !d.warnings.includes(x))],
      }));
      // 체크리스트로 이미 확정했다면, 웹 시세 입력으로 확정 결과를 다시 계산 (위 price는 확정 전 등급 기준이라)
      const cur = latest.current;
      if (cur?.checked && w.priceInput) confirm(cur.checked, undefined, { ...cur, priceInput: w.priceInput, sources: { ...cur.sources, web: w.web } });
    } catch { /* 웹 시세 없이도 결과는 그대로 */ } finally { setWebLoading(false); }
  }

  // 미확인 부위를 체크리스트로 답해서 등급 확정 (모델 호출 없이 바로 다시 계산)
  async function confirm(answers: Record<string, string>, webMedian?: number, cur: any = latest.current): Promise<boolean> {
    if (!cur) return false;
    const base = cur.original ?? { defects: cur.defects, unverified: cur.unverified, grade: cur.grade, price: cur.price, texts: cur.texts, warnings: cur.warnings };
    setConfirming(true);
    try {
      const res = await fetch("/api/confirm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defects: base.defects, unverified: base.unverified, fadeTag: cur.fadeTag, answers, priceInput: cur.priceInput, webMedian: webMedian ?? cur.sources?.web?.median ?? null }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error(r.error ?? "등급 확정 중 오류가 났어요");
      // 가격 계산에서 나온 경고만 새것으로 바꾸고, 나머지(식별·LOT 안내 등)는 유지
      const keep = (base.warnings as string[]).filter((w) => !(base.price.warnings as string[]).includes(w));
      setData((d: any) => d && ({ ...d, original: base, checked: answers, lastAnswers: answers, grade: r.grade, price: r.price, defects: r.defects, unverified: r.unverified, texts: r.texts, warnings: [...keep, ...r.warnings] }));
      return true;
    } catch (e: any) { setError(e.message ?? String(e)); return false; } finally { setConfirming(false); }
  }
  // 체크 취소: 사진 검수 결과로 되돌리기
  function resetCheck() {
    setData((d: any) => d?.original ? ({ ...d, ...d.original, original: undefined, checked: undefined }) : d);
  }

  async function inspect(list: Photo[]) {
    const fd = new FormData();
    list.forEach((p, i) => { fd.append("photos", p.file, `photo_${i + 1}.jpg`); fd.append("slots", p.slot ?? ""); }); // 칸 이름도 같은 순서로
    fd.append("category", category);
    if (productName.trim()) fd.append("name", productName.trim());
    const res = await fetch("/api/inspect", { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "검수 중 오류가 났어요");
    return json;
  }

  // 부위별 가이드 사진(하자 부위·택 칸 제외)이 모두 있으면 이미 다 찍은 것 → 체크리스트를 띄우지 않는다
  const NOT_PART = /하자 부위|택/;
  const allPartsShot = (list: Photo[]) => GUIDE[category].filter((g) => !NOT_PART.test(g)).every((g) => list.some((p) => p.slot === g));
  const needCheck = (json: any, list: Photo[]) => json.unverified?.length > 0 && !allPartsShot(list);

  async function start() {
    setError(""); setStep("progress"); setData(null);
    try {
      const json = await inspect(photos);
      setData(json); setStep(needCheck(json, photos) ? "check" : "report"); // 미확인이 있으면 리포트 전에 체크리스트
      if (json.webPending) loadWeb(json.webPending);
    } catch (e: any) { setError(e.message ?? String(e)); setStep("upload"); }
  }

  // 미확인 부위 사진을 추가해서 다시 검수
  async function addAndReinspect(file: File) {
    setAdding(true);
    try {
      const small = await shrink(file).catch(() => file as Blob);
      const p: Photo = { id: uid(), file: small, url: URL.createObjectURL(small), slot: "추가" };
      const list = [...photos.slice(0, MAX_PHOTOS - 1), p];
      setPhotos(list);
      const json = await inspect(list);
      setData(json);
      // 체크리스트 화면에서 사진을 추가했으면: 아직 미확인이 남았을 때만 체크리스트에 머문다
      setStep((s) => (s === "check" && json.unverified?.length > 0 ? "check" : "report"));
      if (json.webPending) loadWeb(json.webPending);
    } catch (e: any) { setError(e.message ?? String(e)); } finally { setAdding(false); }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-primary/15 via-primary-soft to-info-bg">
      {/* 넓은 화면(웹)용 상단 바 (리포트는 자체 상단 바를 쓴다) */}
      {step !== "report" && <nav className="hidden lg:block border-b border-white/60 bg-white/30 backdrop-blur-lg">
        <div className="max-w-[1120px] mx-auto px-2xl h-[64px] flex items-center justify-between">
          <button onClick={() => setStep("upload")} className="flex items-center gap-sm">
            <span className="w-8 h-8 rounded-[8px] bg-primary text-on-primary flex items-center justify-center text-label-md font-bold">2L</span>
            <span className="text-title-md font-bold">2ndLook <span className="text-on-surface-variant">세컨룩</span></span>
          </button>
          <span className="text-label-md font-bold text-on-surface-variant">사진 한 번이면 끝나는 중고 의류 검수</span>
        </div>
      </nav>}
      <div className={step === "report" ? "hidden" : "max-w-[430px] lg:max-w-[1120px] mx-auto px-lg lg:px-2xl lg:pt-xl"}>
        {step === "upload" && (
          <UploadScreen category={category} setCategory={setCategory} name={productName} setName={setProductName} photos={photos} addPhotos={addPhotos} removePhoto={removePhoto}
            mode={mode} setMode={setMode} onStart={start} error={error} />
        )}
        {step === "progress" && <ProgressScreen photos={photos} done={!!data} />}
        {step === "check" && data && (
          <CheckScreen parts={data.original?.unverified ?? data.unverified} range={(data.original?.grade ?? data.grade).range} initial={data.lastAnswers}
            photos={photos} confirming={confirming} adding={adding} error={error}
            onConfirm={async (a) => { if (await confirm(a)) setStep("report"); }}
            onSkip={() => { resetCheck(); setStep("report"); }}
            onAddPhoto={addAndReinspect} />
        )}
      </div>
      {step === "report" && data && (
        <ReportScreen data={data} photos={photos} mode={mode} setMode={setMode} webLoading={webLoading}
          onBack={() => setStep("upload")} onAddPhoto={addAndReinspect} adding={adding}
          onRecheck={allPartsShot(photos) ? undefined : () => { resetCheck(); setStep("check"); }} />
      )}
    </main>
  );
}
