// POST /api/inspect  (multipart/form-data: photos[] 1~10장)
import { runInspection } from "@/lib/inspectFlow";
import { MAX_PHOTOS } from "@/lib/gemini/inspect";

export const maxDuration = 120;

// 용량 제한 (12-03 완화): 화면에서 한 장 700KB 이하로 줄여 보내지만, 줄이기에 실패한 원본이 섞여도 받도록 넉넉하게
// 한 장 7MB(Gemini에 사진을 직접 넣을 때의 한 장 한도), 합계 20MB (Cloud Run 요청 한도 32MB 안쪽)
const MAX_FILE_BYTES = 7 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const files = form.getAll("photos").filter((f): f is File => f instanceof File);
    if (files.length === 0) return Response.json({ error: "사진을 올려 주세요" }, { status: 400 });
    if (files.length > MAX_PHOTOS) return Response.json({ error: `최대 ${MAX_PHOTOS}장까지 올릴 수 있어요` }, { status: 400 });
    const total = files.reduce((s, f) => s + f.size, 0);
    if (files.some((f) => f.size > MAX_FILE_BYTES)) return Response.json({ error: "사진 한 장이 너무 커요 (한 장 최대 7MB). 휴대폰 카메라로 다시 찍거나 캡처해서 올려 주세요" }, { status: 400 });
    if (total > MAX_TOTAL_BYTES) return Response.json({ error: "사진 용량이 너무 커요 (합계 최대 20MB). 사진 수를 줄여 주세요" }, { status: 400 });
    if (files.some((f) => !f.type.startsWith("image/"))) return Response.json({ error: "이미지 파일만 올릴 수 있어요" }, { status: 400 });

    // 사진은 메모리에서만 쓰고 저장하지 않는다
    // 사용자가 사진을 올린 가이드 칸 이름(앞·뒤·가랑이 등). 사진과 같은 순서로 온다
    const slots = form.getAll("slots").map((s) => String(s).replace(/[^\p{L}\p{N}·\s]/gu, "").slice(0, 12));
    const photos = await Promise.all(files.map(async (f, i) => ({
      data: Buffer.from(await f.arrayBuffer()).toString("base64"),
      mimeType: f.type || "image/jpeg",
      slot: slots[i] || undefined,
    })));

    const web = form.get("web") !== "off";
    const category = String(form.get("category") ?? "auto");
    // 상품명(선택): 줄바꿈·따옴표를 빼고 60자까지만
    const name = String(form.get("name") ?? "").replace(/[\r\n"`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || undefined;
    const t0 = Date.now();
    const result = await runInspection(photos, { web, category, name });
    // 진단용 (12-04): 사진이 줄여져서 왔는지, 미확인 부위가 있었는지(→ 체크리스트), 전체 시간
    const r: any = result;
    console.log(`[inspect] 요청 사진 ${files.length}장 · 합계 ${(total / 1048576).toFixed(1)}MB · 가장 큰 사진 ${(Math.max(...files.map((f) => f.size)) / 1048576).toFixed(1)}MB · 칸 ${slots.filter(Boolean).join(",") || "없음"} · 미확인 ${r.unverified?.length ?? 0}개 · 전체 ${Date.now() - t0}ms`);
    if (!result.ok) return Response.json({ error: "옷·신발·가방의 상태 검수만 도와드려요" }, { status: 422 });
    return Response.json(result);
  } catch (e) {
    const msg = String(e);
    const status = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|모든 모델/.test(msg) ? 503 : 500;
    console.error("[inspect]", msg.slice(0, 300));
    return Response.json({ error: status === 503 ? "지금 사용자가 많아요. 잠시 후 다시 시도해 주세요" : "검수 중 오류가 났어요" }, { status });
  }
}
