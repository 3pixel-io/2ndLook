// 카드·원본 보기에 쓸 정면 사진 번호 고르기
// ① 사용자가 '앞'(신발은 '옆') 칸에 올린 사진
// ② AI가 사진마다 붙인 종류(photoViews)에서 '전체앞' → '전체옆' → (뒷면만 있으면) '전체뒤'
// ③ AI가 고른 frontPhoto (디테일 칸·부분·택 사진이 아니면)
// ④ 디테일 칸이 아닌 첫 사진
const FRONT_SLOTS = ["앞", "옆"];
const DETAIL_SLOT = /뒤|택|하자|허리|버튼|가랑이|밑단|소매|소맷|겨드랑|지퍼|안감|손잡이|모서리|밑창|추가/;

export function frontPhotoOf(photos: { slot?: string }[], ai?: number | null, views: string[] = []): number | null {
  if (!photos.length) return null;
  const bySlot = photos.findIndex((p) => p.slot && FRONT_SLOTS.includes(p.slot));
  if (bySlot >= 0) return bySlot + 1;
  const okView = (i: number) => views.length !== photos.length || !/부분|택/.test(views[i] ?? ""); // 개수가 안 맞으면 종류는 무시
  if (views.length === photos.length) {
    for (const v of ["전체앞", "전체옆", "전체뒤"]) {
      // 전체앞·전체옆은 디테일 칸에 잘못 올린 사진은 건너뛰고, 전체뒤는 '뒤' 칸 사진이어도 쓴다
      const i = views.findIndex((x, k) => x === v && (v === "전체뒤" || !DETAIL_SLOT.test(photos[k].slot ?? "")));
      if (i >= 0) return i + 1;
    }
  }
  if (ai && ai >= 1 && ai <= photos.length && !DETAIL_SLOT.test(photos[ai - 1].slot ?? "") && okView(ai - 1)) return ai;
  const plain = photos.findIndex((p, i) => !DETAIL_SLOT.test(p.slot ?? "") && okView(i));
  return (plain >= 0 ? plain : 0) + 1;
}
