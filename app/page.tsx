"use client";
// 최소 화면 (작동 확인용). 12-03에 Stitch 디자인으로 교체.
import { useState } from "react";

async function shrink(file: File, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.85));
}

export default function Home() {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState<"sell" | "buy">("sell");
  const [webLoading, setWebLoading] = useState(false);

  // 검수 결과를 먼저 보여 주고, 웹 시세는 뒤에서 불러와 덧붙인다
  async function loadWeb(pending: any) {
    setWebLoading(true);
    try {
      const res = await fetch("/api/web-price", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pending) });
      const w = await res.json();
      setData((d: any) => d && ({
        ...d,
        sources: { ...d.sources, web: w.web },
        warnings: [...d.warnings, ...(w.warnings ?? [])],
        meta: { ...d.meta, webMs: w.webMs },
      }));
    } catch { /* 웹 시세 없이도 결과는 그대로 */ } finally { setWebLoading(false); }
  }

  async function submit() {
    setBusy(true); setErr(""); setData(null);
    try {
      const fd = new FormData();
      for (const f of files.slice(0, 10)) fd.append("photos", await shrink(f), f.name);
      const res = await fetch("/api/inspect", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) setErr(json.error ?? "오류"); else { setData(json); if (json.webPending) loadWeb(json.webPending); }
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  }

  const won = (n?: number | null) => (n == null ? "-" : `${n.toLocaleString("ko-KR")}원`);

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 16, fontFamily: "system-ui" }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>2ndLook · 검수 테스트</h1>
      <p>사진 6장 권장, 최대 10장</p>
      <input type="file" accept="image/*" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      <p>{files.length}장 선택</p>
      <button disabled={!files.length || busy} onClick={submit} style={{ padding: "12px 20px", background: "#2B4CC9", color: "#fff", borderRadius: 12, border: 0 }}>
        {busy ? "검수 중… (20초 안팎)" : "검수 시작하기"}
      </button>
      {err && <p style={{ color: "#B42318" }}>{err}</p>}

      {data && (
        <section style={{ marginTop: 24, display: "grid", gap: 12 }}>
          <div style={{ fontSize: 40, fontWeight: 800 }}>
            {data.grade.range.join("~")} {data.fadeTag && <span style={{ fontSize: 16, padding: "2px 8px", background: "#EEF0F3", color: "#4A5361", borderRadius: 8 }}>{data.fadeTag}</span>}
          </div>
          <div>{data.grade.reason} · 신뢰도 {data.price.confidence}</div>
          <div>{data.item.brand} {data.item.line} · {data.item.color} · {data.item.era} {data.item.size}</div>

          <div>
            <button onClick={() => setView("sell")} disabled={view === "sell"}>팔 때</button>{" "}
            <button onClick={() => setView("buy")} disabled={view === "buy"}>살 때</button>
          </div>
          {view === "sell" ? (
            <div><b style={{ fontSize: 28 }}>{won(data.price.sell?.value)}</b> (범위 {won(data.price.sell?.low)} ~ {won(data.price.sell?.high)})<br /><small>{data.price.sell?.formula}</small></div>
          ) : (
            <div><b style={{ fontSize: 28 }}>최대 {won(data.price.buy?.max)}</b><br /><small>{data.price.buy?.formula}</small><br />협상 포인트: {data.texts.negotiation.join(", ") || "없음"}</div>
          )}

          <h3>하자 {data.defects.length}</h3>
          <ul>{data.defects.map((d: any, i: number) => <li key={i}>사진 {d.photo} · {d.area} · {d.kind} · <b>{d.severity}</b> — {d.note}</li>)}</ul>
          {data.unverified.length > 0 && <p>미확인: {data.unverified.join(", ")}</p>}
          {data.photoSuggestions?.length > 0 && <ul style={{ color: "#2B4CC9" }}>{data.photoSuggestions.map((p: string, i: number) => <li key={i}>📷 {p}</li>)}</ul>}

          <h3>하자 고지 문구</h3>
          <pre style={{ whiteSpace: "pre-wrap", background: "#F3F4F6", color: "#1A1D23", padding: 12, borderRadius: 8 }}>{data.texts.disclosure}</pre>

          <h3>근거</h3>
          <p>실거래 {data.sources.real.count}건 ({data.sources.real.level}{data.sources.real.colorMatched ? ", 같은 색상" : ""}) · 웹 {webLoading ? "찾는 중…" : `${data.sources.web?.items?.length ?? 0}건`}</p>
          {data.sources.web?.items?.length > 0 && <ul>{data.sources.web.items.map((w: any, i: number) => <li key={i}>{w.platform} · {w.type === "real" ? "판매완료" : "판매 중"} · {won(w.price)}</li>)}</ul>}
          <ul>{data.sources.real.samples.map((s: any, i: number) => <li key={i}>{s.date} {s.name} {won(s.price)}</li>)}</ul>
          {data.warnings.map((w: string, i: number) => <p key={i} style={{ color: "#8A5A00" }}>⚠ {w}</p>)}
          <small>모델 {data.meta.model} · 검수 {(data.meta.inspectMs / 1000).toFixed(1)}초 · 웹 {(data.meta.webMs / 1000).toFixed(1)}초 · 전체 {(data.meta.totalMs / 1000).toFixed(1)}초</small>
          <details><summary>원본 JSON</summary><pre style={{ fontSize: 12 }}>{JSON.stringify(data, null, 2)}</pre></details>
        </section>
      )}
    </main>
  );
}
