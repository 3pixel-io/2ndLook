// 정답 데이터 평가: npx tsx --env-file=.env.local eval/run.ts --limit 10
//   옵션: --limit N  --group 501|B11|RUSSELL  --ids 501_01,B11_04  --repeat 3 (일관성)
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "fs";
import path from "path";
import Papa from "papaparse";
import { inspectPhotos } from "../lib/gemini/inspect";
import { gradeRule } from "../lib/tools/gradeRule";
import type { FadeTag, Grade } from "../lib/types";

const args = Object.fromEntries(process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => {
  if (a.startsWith("--")) acc.push([a.slice(2), arr[i + 1] ?? ""]);
  return acc;
}, []));
const LIMIT = Number(args.limit ?? 10), REPEAT = Number(args.repeat ?? 1);

const ORDER: Grade[] = ["S", "A", "B", "C"];
const idx = (g: string) => ORDER.indexOf(g as Grade);

type Row = Record<string, string>;
const key = (r: Row) => `${r.group}_${String(r.no).padStart(2, "0")}`;
const rows = Papa.parse<Row>(readFileSync("eval/answer_key.csv", "utf8").replace(/^﻿/, ""), { header: true, skipEmptyLines: true }).data
  .filter((r) => Number(r.photo_count) > 0)
  .filter((r) => !args.group || r.group === args.group)
  .filter((r) => !args.ids || args.ids.split(",").includes(key(r)));

// 등급이 골고루 섞이도록 A·B·C·B~C 순으로 돌려가며 고름
const byGrade = new Map<string, Row[]>();
rows.forEach((r) => byGrade.set(r.grade, [...(byGrade.get(r.grade) ?? []), r]));
const picked: Row[] = [];
while (picked.length < Math.min(LIMIT, rows.length)) {
  for (const list of byGrade.values()) if (list.length && picked.length < LIMIT) picked.push(list.shift()!);
}

function loadPhotos(dir: string) {
  const p = path.join("eval/photos", dir);
  return readdirSync(p).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort()
    .map((f) => ({ data: readFileSync(path.join(p, f)).toString("base64"), mimeType: f.toLowerCase().endsWith("png") ? "image/png" : "image/jpeg" }));
}

async function main() {
const out: Row[] = [];
for (const r of picked) {
  const photos = loadPhotos(r.photo_dir);
  const grades: string[] = [];
  for (let k = 0; k < REPEAT; k++) {
    try {
      const { result, ms, tokens, model } = await inspectPhotos(photos);
      const fade = result.fadeTag === "none" ? null : (result.fadeTag as FadeTag);
      const g = gradeRule(result.defects as any, result.unverified, fade);
      grades.push(g.value);
      const gold = r.grade;                                       // "B~C"면 둘 다 정답
      const golds = gold.includes("~") ? gold.split("~") : [gold];
      const exact = golds.includes(g.value);
      const within1 = golds.some((x) => Math.abs(idx(x) - idx(g.value)) <= 1);
      out.push({
        id: key(r), run: String(k + 1), gold, pred: g.value, range: g.range.join("~"), exact: exact ? "1" : "0", within1: within1 ? "1" : "0",
        gold_fade: r.fade_tag || "-", pred_fade: result.fadeTag,
        pred_brand: result.item.brand, pred_line: result.item.line, pred_color: result.item.color,
        pred_defects: result.defects.map((d) => `${d.photo}:${d.area}:${d.kind}:${d.severity}`).join(" | "),
        gold_desc: `${r.memo} / ${r.desc}`, unverified: result.unverified.join(","), ms: String(ms), tokens: String(tokens ?? ""), model,
      });
      console.log(`${key(r)} 정답 ${gold} → 예측 ${g.value} ${exact ? "✅" : within1 ? "🟡" : "❌"}  (${result.defects.length}개 하자, ${result.fadeTag}, ${(ms / 1000).toFixed(1)}s, ${model})`);
    } catch (e) {
      console.log(`${key(r)} 오류: ${String(e).slice(0, 160)}`);
    }
    await new Promise((res) => setTimeout(res, 1500));   // 연속 호출 간격 (할당량 보호)
  }
  if (REPEAT > 1) console.log(`   일관성: ${grades.join(", ")} ${new Set(grades).size === 1 ? "✅ 같음" : "❌ 다름"}`);
}

const n = out.length || 1;
const pct = (k: string) => `${Math.round((out.filter((o) => o[k] === "1").length / n) * 100)}%`;
console.log(`\n== 요약 (${out.length}회) ==\n정확히 일치: ${pct("exact")}\n1등급 이내: ${pct("within1")}\n평균 응답: ${(out.reduce((s, o) => s + Number(o.ms), 0) / n / 1000).toFixed(1)}초`);

if (!existsSync("eval/results")) mkdirSync("eval/results");
const file = `eval/results/run_${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
writeFileSync(file, "\uFEFF" + Papa.unparse(out));
console.log(`결과 저장: ${file}  (pred_defects와 gold_desc를 나란히 보고 놓친 하자·없는 하자를 세요)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
