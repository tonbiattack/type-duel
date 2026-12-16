/**
 * ドキュメント（README・index.html）の問題数表記が問題データと一致しているかを検証する。
 *
 * 問題を追加したまま `npm run sync:counts` を忘れると、このテストが落ちる。
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { allQuestions } from "../src/data/questions";
import { countByMode } from "../src/lib/validate";
import { GAME_MODES } from "../src/types/question";

const README = readFileSync(resolve(process.cwd(), "README.md"), "utf8");
const INDEX_HTML = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

const MODE_NAMES = { duel: "Duel", infer: "Infer", detective: "Detective" } as const;

/** 文字列中の `全 N 問` から N をすべて取り出す。 */
function extractTotals(text: string): number[] {
  return [...text.matchAll(/全\s*(\d+)\s*問/g)].flatMap((match) => {
    const digits = match[1];
    return digits === undefined ? [] : [Number(digits)];
  });
}

describe("問題数の表記同期", () => {
  it("README のモード別問題数が実データと一致する", () => {
    const counts = countByMode(allQuestions);
    for (const mode of GAME_MODES) {
      const label = MODE_NAMES[mode];
      const pattern = new RegExp(
        `\\|\\s*\\*\\*${label}\\*\\*[^\\n]*\\|\\s*${counts[mode]}\\s*問\\s*\\|`,
      );
      expect(README, `${label} の問題数`).toMatch(pattern);
    }
  });

  it("README の全体問題数が実データと一致する", () => {
    const totals = extractTotals(README);
    expect(totals.length).toBeGreaterThan(0);
    expect(totals.every((count) => count === allQuestions.length)).toBe(true);
  });

  it("index.html の全体問題数が実データと一致する", () => {
    const totals = extractTotals(INDEX_HTML);
    expect(totals.length).toBeGreaterThan(0);
    expect(totals.every((count) => count === allQuestions.length)).toBe(true);
  });
});
