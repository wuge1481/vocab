// 最终验收: 检查本地词书完整性 + 线上站点可访问性
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BOOKS = join(__dirname, "books");
const EXPECT = {
  gaokao: "高考词汇 3500", cet4: "英语四级 CET-4", cet6: "英语六级 CET-6", kaoyan: "考研英语",
  ielts: "雅思 IELTS", toefl: "托福 TOEFL",
  n5: "日语 JLPT N5", n4: "日语 JLPT N4", n3: "日语 JLPT N3", n2: "日语 JLPT N2", n1: "日语 JLPT N1", kana: "五十音",
};
let allOk = true;
let totalWords = 0, totalSent = 0;
const missing = [];
for (const [id, name] of Object.entries(EXPECT)) {
  const p = join(BOOKS, id + ".json");
  if (!existsSync(p)) { console.log(`❌ ${id} (${name}): 文件缺失`); allOk = false; continue; }
  const j = JSON.parse(readFileSync(p, "utf8"));
  const words = j.words || [];
  const withSent = words.filter((w) => w.sentences && w.sentences.length > 0).length;
  totalWords += words.length;
  totalSent += withSent;
  const ok = withSent === words.length;
  if (!ok) missing.push(`${id}: 缺 ${words.length - withSent}`);
  console.log(`${ok ? "✅" : "⚠️"} ${id} (${name}): ${words.length} 词, 例句 ${withSent}/${words.length}`);
}
console.log(`\n合计: ${totalWords} 词, 例句覆盖 ${totalSent}/${totalWords} (${(100 * totalSent / totalWords).toFixed(2)}%)`);
if (missing.length) { console.log("待补:", missing.join(" | ")); allOk = false; }

console.log("\n=== 线上站点 ===");
for (const [name, p] of [
  ["首页", "https://wuge1481.github.io/vocab/"],
  ["app.js", "https://wuge1481.github.io/vocab/app.js"],
  ["词书索引", "https://wuge1481.github.io/vocab/books/index.json"],
  ["搜索索引", "https://wuge1481.github.io/vocab/search.json"],
  ["manifest", "https://wuge1481.github.io/vocab/manifest.webmanifest"],
  ["sw", "https://wuge1481.github.io/vocab/sw.js"],
]) {
  try {
    const r = await fetch(p, { cache: "no-store" });
    console.log(`${r.status === 200 ? "✅" : "❌"} ${name}: ${r.status}`);
    if (r.status !== 200) allOk = false;
  } catch (e) { console.log(`❌ ${name}: ${e.message}`); allOk = false; }
}
try {
  const idx = await (await fetch("https://wuge1481.github.io/vocab/books/index.json", { cache: "no-store" })).json();
  console.log("线上词书:", idx.map((b) => b.id).join(", "));
  const need = Object.keys(EXPECT);
  const have = idx.map((b) => b.id);
  const missB = need.filter((x) => !have.includes(x));
  if (missB.length) { console.log("❌ 线上缺少词书:", missB.join(", ")); allOk = false; }
} catch (e) { console.log("索引解析失败:", e.message); allOk = false; }

console.log(allOk ? "\n🎉 全部通过" : "\n⚠️ 存在未通过项");
process.exit(allOk ? 0 : 1);
