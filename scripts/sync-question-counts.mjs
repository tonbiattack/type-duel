/**
 * README.md と index.html の問題数表記を問題データから集計して同期する。
 *
 * 使い方:
 *   node scripts/sync-question-counts.mjs           # 表記を書き換える
 *   node scripts/sync-question-counts.mjs --check   # 差分があれば終了コード 1
 *   node scripts/sync-question-counts.mjs --github  # GitHub リポジトリの説明も更新（要 gh）
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const REPO = "tonbiattack/type-duel";

const root = fileURLToPath(new URL("../", import.meta.url));
const readmePath = fileURLToPath(new URL("../README.md", import.meta.url));
const htmlPath = fileURLToPath(new URL("../index.html", import.meta.url));

/** README のモード別テーブルで使う表示名。 */
const MODE_LABELS = [
  { mode: "duel", label: "Duel" },
  { mode: "infer", label: "Infer" },
  { mode: "detective", label: "Detective" },
];

/** 問題データから現在の件数を集計する。 */
async function loadStats() {
  const server = await createServer({
    root,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const data = await server.ssrLoadModule("/src/data/questions/index.ts");
    const validate = await server.ssrLoadModule("/src/lib/validate.ts");
    return {
      total: data.allQuestions.length,
      counts: validate.countByMode(data.allQuestions),
    };
  } finally {
    await server.close();
  }
}

/**
 * 指定した表記が必ず存在することを確認して置換する。
 *
 * 表記が消えたり複製されたりしたときに黙って成功しないよう、
 * 想定件数と一致しなければエラーにする。
 */
function replaceRequired(content, pattern, replacement, label, { multiple = false } = {}) {
  const globalPattern = new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  );
  const occurrences = content.match(globalPattern) ?? [];
  if (occurrences.length === 0 || (!multiple && occurrences.length !== 1)) {
    throw new Error(
      `[sync-question-counts] ${label}: 表記が ${occurrences.length} 件見つかりました` +
        `（${multiple ? "1 件以上" : "1 件"}必要）`,
    );
  }
  return content.replace(pattern, replacement);
}

/** 集計結果を各ドキュメントへ反映した文字列を返す。 */
function applyCounts(stats, { readme, html }) {
  let nextReadme = readme;
  for (const { mode, label } of MODE_LABELS) {
    const pattern = new RegExp(`(\\|\\s*\\*\\*${label}\\*\\*[^\\n]*\\|\\s*)\\d+(\\s*問\\s*\\|)`);
    nextReadme = replaceRequired(
      nextReadme,
      pattern,
      `$1${stats.counts[mode]}$2`,
      `README の ${label} 問題数`,
    );
  }
  nextReadme = replaceRequired(
    nextReadme,
    /(全\s*)\d+(\s*問の正答)/,
    `$1${stats.total}$2`,
    "README の全体問題数",
  );

  const nextHtml = replaceRequired(
    html,
    /全\s*\d+\s*問/g,
    `全 ${stats.total} 問`,
    "index.html の全体問題数",
    { multiple: true },
  );

  return { readme: nextReadme, html: nextHtml };
}

const check = process.argv.includes("--check");
const syncGithub = process.argv.includes("--github");
const [readme, html] = await Promise.all([
  readFile(readmePath, "utf8"),
  readFile(htmlPath, "utf8"),
]);
const stats = await loadStats();
const next = applyCounts(stats, { readme, html });

const changed = [];
if (next.readme !== readme) {
  changed.push("README.md");
  if (!check) {
    await writeFile(readmePath, next.readme, "utf8");
  }
}
if (next.html !== html) {
  changed.push("index.html");
  if (!check) {
    await writeFile(htmlPath, next.html, "utf8");
  }
}

if (syncGithub && !check) {
  const description =
    `TypeScript の型を読んで一瞬で見抜く短時間型パズルゲーム。` +
    `Duel / Infer / Detective の3モード、全${stats.total}問をコンパイラで検証。`;
  execFileSync("gh", ["api", "-X", "PATCH", `repos/${REPO}`, "-f", `description=${description}`], {
    stdio: "inherit",
  });
}

const summary =
  `問題数: 全 ${stats.total} 問` +
  `（Duel ${stats.counts.duel} / Infer ${stats.counts.infer} / Detective ${stats.counts.detective}）`;

if (check) {
  if (changed.length > 0) {
    console.error(
      `問題数の表記が最新ではありません: ${changed.join(", ")}。\n` +
        "`npm run sync:counts` を実行してください。",
    );
    process.exitCode = 1;
  } else {
    console.log(`OK: ${summary}`);
  }
} else if (changed.length > 0) {
  console.log(`更新: ${changed.join(", ")}\n${summary}`);
} else {
  console.log(`変更なし\n${summary}`);
}
