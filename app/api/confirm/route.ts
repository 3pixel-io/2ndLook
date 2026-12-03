// POST /api/confirm  { defects, unverified, fadeTag, answers, priceInput, webMedian? }
// 미확인 부위를 판매자가 체크리스트로 답하면 등급·가격·게이지·판매글을 다시 계산한다 (모델 호출 없음, 즉시)
import { confirmGrade, type ConfirmInput } from "@/lib/tools/confirmGrade";

export async function POST(req: Request) {
  try {
    const q = (await req.json()) as ConfirmInput;
    if (!Array.isArray(q?.defects) || !Array.isArray(q?.unverified) || !q?.priceInput || typeof q?.answers !== "object")
      return Response.json({ error: "defects, unverified, answers, priceInput이 필요해요" }, { status: 400 });
    return Response.json(confirmGrade(q));
  } catch (e) {
    console.error("[confirm]", String(e).slice(0, 200));
    return Response.json({ error: "등급 확정 중 오류가 났어요" }, { status: 500 });
  }
}
