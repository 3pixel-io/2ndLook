"use client";
// 2ndLook 메인: 업로드 → 진행 → 리포트 (Stitch 디자인 1차 구현, 12-03)
import { useEffect, useRef, useState } from "react";
import { UploadScreen, GUIDE, MAX_PHOTOS, type Category, type Mode, type Photo } from "@/components/UploadScreen";
import { CheckScreen } from "@/components/CheckScreen";
import { ProgressScreen } from "@/components/ProgressScreen";
import { ReportScreen } from "@/components/ReportScreen";
import { Onboarding, ONBOARD_KEY } from "@/components/Onboarding";
import { deleteHistory, listHistory, makeThumb, saveHistory, type HistoryRecord } from "@/lib/history";

// 사진 줄이기 (12-03 용량 제한 해소): 한 장을 700KB 이하 JPEG로. 10장이어도 7MB 안쪽이라 서버 제한에 안 걸린다
//  - 1280px·품질 0.8부터 시작해, 크면 품질과 크기를 단계적으로 낮춘다 (12-04: 350KB 목표)
//  - 브라우저가 못 여는 형식(일부 HEIC 등)은 <img>로 한 번 더 시도, 그래도 안 되면 원본 그대로 (서버가 한 장 7MB까지 받음)
const PHOTO_TARGET = 350 * 1024; // 12-04: 700KB → 350KB (모바일 사진 올리기가 10초 넘게 걸려서. AI는 큰 사진도 내부에서 줄여서 보므로 1280px이면 충분)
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
    for (const [max, q] of [[1280, 0.8], [1280, 0.7], [1280, 0.6], [1024, 0.6]] as const) {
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
  const [preparing, setPreparing] = useState<{ done: number; total: number } | null>(null); // 사진 줄이는 중 (n/전체)
  const [uploadPct, setUploadPct] = useState<number | null>(null); // 사진 올리기 진행률 (12-04: 진행 화면에 실제 단계 표시)
  // 12-04: 내 검수 기록 (이 브라우저에만 저장)
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const thumbRef = useRef<string | null>(null); // 지금 리포트의 정면 사진 썸네일
  const skipSave = useRef(false); // 기록을 열기만 했을 때는 다시 저장하지 않는다 (목록 순서가 바뀌지 않게)
  useEffect(() => { setHistory(listHistory()); }, []);
  // 12-04: 처음 접속하면 간단 사용설명을 띄운다 (닫으면 이 브라우저에서는 다시 안 뜸)
  const [showHelp, setShowHelp] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(ONBOARD_KEY)) setShowHelp(true); } catch { /* 저장소를 못 쓰면 띄우지 않음 */ } }, []);
  const closeHelp = () => { setShowHelp(false); try { localStorage.setItem(ONBOARD_KEY, "1"); } catch { /* 무시 */ } };
  const latest = useRef<any>(null); // 웹 시세가 늦게 도착했을 때 최신 결과(체크 여부)를 보기 위해
  useEffect(() => { latest.current = data; }, [data]);

  async function addPhotos(files: File[], slot?: string) {
    if (!files.length) return;
    setError("");
    if (slot) setPhotos((ps) => ps.filter((p) => p.slot !== slot)); // 같은 칸이면 교체
    setPreparing((p) => ({ done: p?.done ?? 0, total: (p?.total ?? 0) + files.length }));
    // 12-04 속도: 2장씩 동시에 줄이고, 줄인 사진은 바로바로 화면에 넣는다 (예전: 한 장씩 전부 끝난 뒤에야 한꺼번에 표시 → 10장이면 한참 빈 화면)
    // 휴대폰 메모리 (12-04 튕김 해결): 동시에 2장까지만 풀고, 화면에는 원본이 아니라 줄인 사진을 쓴다
    // 줄이기에 실패한 사진은 원본으로 (한 장 실패로 전체가 안 들어가는 일이 없게)
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const f = files[next++];
        const small = await shrink(f).catch(() => f as Blob);
        const p: Photo = { id: uid(), file: small, url: URL.createObjectURL(small), slot };
        setPhotos((ps) => (ps.length >= MAX_PHOTOS ? (URL.revokeObjectURL(p.url), ps) : [...ps, p]));
        setPreparing((s) => s && { ...s, done: s.done + 1 });
      }
    };
    try {
      await Promise.all([worker(), worker()]);
    } catch (e: any) {
      console.error("[addPhotos]", e);
      setError(`사진을 넣지 못했어요: ${e?.message ?? e}. 다른 브라우저(크롬·사파리)로 열어 보세요`);
    } finally {
      setPreparing(null); // 다 끝났거나 오류면 잠금 해제
    }
  }
  // 12-04: 사진 한 번에 지우기 (메모리에서도 내린다)
  const clearPhotos = () => setPhotos((ps) => { ps.forEach((p) => URL.revokeObjectURL(p.url)); return []; });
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
        // 지난 웹 시세의 가격 안내는 지우고 새 안내로 (상품명을 고쳐 다시 조회할 때 이전 안내가 남지 않게)
        warnings: [...d.warnings.filter((x: string) => !(d.webWarnings ?? []).includes(x)), ...(w.price?.warnings ?? []).filter((x: string) => !d.warnings.includes(x))],
        webWarnings: w.price?.warnings ?? [],
      }));
      // 체크리스트로 이미 확정했다면, 웹 시세 입력으로 확정 결과를 다시 계산 (위 price는 확정 전 등급 기준이라)
      const cur = latest.current;
      if (cur?.checked && w.priceInput) confirm(cur.checked, undefined, { ...cur, priceInput: w.priceInput, sources: { ...cur.sources, web: w.web } });
    } catch { /* 웹 시세 없이도 결과는 그대로 */ } finally { setWebLoading(false); }
  }

  // 12-04: 상품명이 틀렸을 때 리포트에서 고쳐 쓰고 웹 시세만 다시 찾는다 (사진 검수는 다시 하지 않음)
  //   검수 단계의 한·영·일 검색어(queries)는 버리고, 새 상품명으로 번역해서 검색한다
  function requery(name: string) {
    const cur = latest.current;
    if (!cur?.webPending || !name.trim()) return;
    // 12-04: 업로드 화면의 상품명(productName)은 건드리지 않는다. 바꾸면 다음 검수에 이전 이름이 남는다
    const pending = { ...cur.webPending, name: name.trim().slice(0, 60), queries: undefined };
    setData((d: any) => d && ({ ...d, webPending: pending, sources: { ...d.sources, web: null } }));
    loadWeb(pending);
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
    // 12-04: fetch 대신 XHR — 사진 올리기 진행률을 받아 진행 화면에 보여 주고, 올리기·분석 시간을 따로 잰다
    const t0 = performance.now();
    let tUp = t0;
    setUploadPct(0);
    const { status, json } = await new Promise<{ status: number; json: any }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/inspect");
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) setUploadPct(Math.round((e.loaded / e.total) * 100)); };
      xhr.upload.onload = () => { tUp = performance.now(); setUploadPct(100); };
      xhr.onload = () => { try { resolve({ status: xhr.status, json: JSON.parse(xhr.responseText) }); } catch { reject(new Error("검수 응답을 읽지 못했어요")); } };
      xhr.onerror = () => reject(new Error("네트워크 오류로 사진을 올리지 못했어요"));
      xhr.ontimeout = () => reject(new Error("시간이 너무 오래 걸려요. 다시 시도해 주세요"));
      xhr.timeout = 120000;
      xhr.send(fd);
    });
    if (status < 200 || status >= 300) throw new Error(json.error ?? "검수 중 오류가 났어요");
    const total = performance.now() - t0;
    json.meta = { ...(json.meta ?? {}), uploadMs: Math.round(tUp - t0), clientMs: Math.round(total) };
    console.log(`[inspect] 올리기 ${Math.round(tUp - t0)}ms · 서버 분석 ${json.meta.inspectMs}ms · 전체 ${Math.round(total)}ms`);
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
      json.recordId = uid(); // 내 검수 기록 id
      thumbRef.current = await makeThumb(photos[(json.frontPhoto ?? 1) - 1]?.url ?? photos[0]?.url);
      setData(json); setStep(needCheck(json, photos) ? "check" : "report"); // 미확인이 있으면 리포트 전에 체크리스트
      if (json.webPending) loadWeb(json.webPending);
    } catch (e: any) { setError(e.message ?? String(e)); setStep("upload"); }
  }

  // 리포트가 바뀔 때마다(웹 시세 도착·체크리스트 확정·다시 조회) 기록을 갱신. 웹 시세를 찾는 중에는 기다렸다가 저장
  useEffect(() => {
    if (!data?.recordId || webLoading || (step !== "report" && step !== "check")) return;
    if (skipSave.current) { skipSave.current = false; return; }
    saveHistory(data.recordId, data, thumbRef.current);
    setHistory(listHistory());
  }, [data, webLoading, step]);

  function openHistory(id: string) {
    const rec = listHistory().find((r) => r.id === id);
    if (!rec) return;
    thumbRef.current = rec.thumb;
    skipSave.current = true;
    setError("");
    setData({ ...rec.data, recordId: rec.id, fromHistory: true });
    setStep("report");
  }
  function removeHistory(id: string) { deleteHistory(id); setHistory(listHistory()); }

  // 미확인 부위 사진을 추가해서 다시 검수
  async function addAndReinspect(file: File) {
    setAdding(true);
    try {
      const small = await shrink(file).catch(() => file as Blob);
      const p: Photo = { id: uid(), file: small, url: URL.createObjectURL(small), slot: "추가" };
      const list = [...photos.slice(0, MAX_PHOTOS - 1), p];
      setPhotos(list);
      const json = await inspect(list);
      json.recordId = latest.current?.recordId ?? uid();
      setData(json);
      // 체크리스트 화면에서 사진을 추가했으면: 아직 미확인이 남았을 때만 체크리스트에 머문다
      setStep((s) => (s === "check" && json.unverified?.length > 0 ? "check" : "report"));
      if (json.webPending) loadWeb(json.webPending);
    } catch (e: any) { setError(e.message ?? String(e)); } finally { setAdding(false); }
  }

  return (
    <main className="min-h-screen bg-[#F2F4F6]">
      {/* 넓은 화면(웹)용 상단 바 (리포트는 자체 상단 바를 쓴다) */}
      {step !== "report" && <nav className="hidden lg:block border-b border-[#E5E8EB] bg-white">
        <div className="max-w-[1120px] mx-auto px-2xl h-[64px] flex items-center justify-between">
          <button onClick={() => setStep("upload")} className="flex items-center gap-sm">
            <span className="w-11 h-11 rounded-[10px] bg-primary text-on-primary flex items-center justify-center text-[28px] leading-none font-black tracking-[-0.08em] pr-[2px]">2L</span> {/* 12-04: 로고 글자가 칸을 꽉 채우게 크고 굵게 */}
            <span className="text-title-md font-bold">2ndLook <span className="text-on-surface-variant">세컨룩</span></span>
          </button>
          <span className="text-label-md font-bold text-on-surface-variant">사진 한 번이면 끝나는 중고 의류 검수</span>
        </div>
      </nav>}
      <div className={step === "report" ? "hidden" : "max-w-[430px] lg:max-w-[1120px] mx-auto px-lg lg:px-2xl lg:pt-xl"}>
        {step === "upload" && (
          <UploadScreen category={category} setCategory={setCategory} name={productName} setName={setProductName} photos={photos} addPhotos={addPhotos} removePhoto={removePhoto}
            mode={mode} setMode={setMode} onStart={start} error={error} preparing={preparing} clearPhotos={clearPhotos}
            history={history} onOpenHistory={openHistory} onDeleteHistory={removeHistory} onHelp={() => setShowHelp(true)} />
        )}
        {step === "progress" && <ProgressScreen photos={photos} done={!!data} uploadPct={uploadPct} />}
        {step === "check" && data && (
          <CheckScreen parts={data.original?.unverified ?? data.unverified} range={(data.original?.grade ?? data.grade).range} initial={data.lastAnswers}
            photos={photos} confirming={confirming} adding={adding} error={error}
            onConfirm={async (a) => { if (await confirm(a)) setStep("report"); }}
            onSkip={() => { resetCheck(); setStep("report"); }}
            onAddPhoto={addAndReinspect} />
        )}
      </div>
      {step === "report" && data && (
        // key: 다른 검수·기록을 열면 리포트 화면을 새로 만든다 (다시 조회 칸에 이전 상품명이 남지 않게)
        <ReportScreen key={data.recordId ?? "new"} data={data} mode={mode} setMode={setMode} webLoading={webLoading}
          // 기록에서 연 리포트는 원본 사진이 없어서 썸네일 한 장으로 카드를 그린다. 사진 추가·체크리스트 다시 하기는 끈다
          photos={data.fromHistory ? (thumbRef.current ? [{ id: "thumb", file: new Blob(), url: thumbRef.current, slot: "앞" }] : []) : photos}
          onBack={() => setStep("upload")} onAddPhoto={addAndReinspect} adding={adding}
          onRecheck={data.fromHistory || allPartsShot(photos) ? undefined : () => { resetCheck(); setStep("check"); }} onRequery={requery} />
      )}
      {showHelp && <Onboarding onClose={closeHelp} />}
    </main>
  );
}
