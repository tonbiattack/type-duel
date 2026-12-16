/**
 * サイトアイコン・OGP 画像・Web マニフェストの参照と実体を検証する。
 *
 * index.html が参照するファイルが欠けたり、画像サイズが仕様とずれたりすると
 * ブラウザや SNS のプレビューが壊れるため、テストで固定する。
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const INDEX_HTML = readFileSync(resolve(ROOT, "index.html"), "utf8");

/** PNG の IHDR チャンクから幅と高さを読む。 */
function pngSize(path: string): { width: number; height: number } {
  const buffer = readFileSync(path);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

/** ICO のエントリから画像サイズ（幅・高さ）の一覧を読む。 */
function icoSizes(path: string): number[] {
  const buffer = readFileSync(path);
  const count = buffer.readUInt16LE(4);
  const sizes: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const offset = 6 + index * 16;
    const width = buffer[offset] ?? 0;
    sizes.push(width === 0 ? 256 : width);
  }
  return sizes;
}

describe("サイトアイコンと OGP 画像", () => {
  it("index.html がアイコン・マニフェスト・OGP 画像を参照する", () => {
    expect(INDEX_HTML).toContain('rel="icon" href="./favicon.ico"');
    expect(INDEX_HTML).toContain('rel="icon" href="./favicon.svg"');
    expect(INDEX_HTML).toContain('rel="icon" href="./favicon-32x32.png"');
    expect(INDEX_HTML).toContain('rel="icon" href="./favicon-16x16.png"');
    expect(INDEX_HTML).toContain('rel="apple-touch-icon" href="./apple-touch-icon.png"');
    expect(INDEX_HTML).toContain('rel="manifest" href="./site.webmanifest"');
    expect(INDEX_HTML).toContain(
      'property="og:image" content="https://tonbiattack.github.io/type-duel/og-image.png"',
    );
    expect(INDEX_HTML).toContain('name="twitter:card" content="summary_large_image"');
    expect(INDEX_HTML).toContain(
      'name="twitter:image" content="https://tonbiattack.github.io/type-duel/og-image.png"',
    );
  });

  it("参照している画像ファイルが存在し、サイズが正しい", () => {
    const files = [
      "favicon.ico",
      "favicon.svg",
      "favicon-16x16.png",
      "favicon-32x32.png",
      "apple-touch-icon.png",
      "icon-192.png",
      "icon-512.png",
      "og-image.png",
      "site.webmanifest",
    ];
    for (const file of files) {
      expect(existsSync(resolve(ROOT, "public", file)), file).toBe(true);
    }

    expect(pngSize(resolve(ROOT, "public", "favicon-16x16.png"))).toEqual({
      width: 16,
      height: 16,
    });
    expect(pngSize(resolve(ROOT, "public", "favicon-32x32.png"))).toEqual({
      width: 32,
      height: 32,
    });
    expect(pngSize(resolve(ROOT, "public", "apple-touch-icon.png"))).toEqual({
      width: 180,
      height: 180,
    });
    expect(pngSize(resolve(ROOT, "public", "icon-192.png"))).toEqual({
      width: 192,
      height: 192,
    });
    expect(pngSize(resolve(ROOT, "public", "icon-512.png"))).toEqual({
      width: 512,
      height: 512,
    });
    expect(pngSize(resolve(ROOT, "public", "og-image.png"))).toEqual({
      width: 1200,
      height: 630,
    });
    expect(icoSizes(resolve(ROOT, "public", "favicon.ico"))).toEqual([16, 32, 48]);
  });

  it("Web マニフェストのアイコンが実在する", () => {
    const manifest = JSON.parse(
      readFileSync(resolve(ROOT, "public", "site.webmanifest"), "utf8"),
    ) as { icons: { src: string; sizes: string }[] };
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const file = icon.src.replace(/^\.\//, "");
      expect(existsSync(resolve(ROOT, "public", file)), icon.src).toBe(true);
    }
  });
});
