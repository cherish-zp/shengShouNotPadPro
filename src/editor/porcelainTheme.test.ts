// @vitest-environment happy-dom
// 「高级白」编辑器主题的选区可见性守卫。
//
// 背景：CodeMirror 6 的选区层（.cm-selectionLayer）固定 z-index: -2，位于行背景之下；
// 浅色主题曾把当前行写成不透明 #F4F7FB，整行背景把选区完全盖住——
// 表现为「选中文字没有高亮」（深色主题的当前行本就是半透明，所以不受影响）。
// 这两个约束钉死在这里：当前行必须半透明，选区必须跟随 --selection 令牌。
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";

const THEME_SRC = readFileSync(new NodeURL("./porcelainTheme.ts", import.meta.url), "utf8");
const INDEX_CSS = readFileSync(new NodeURL("../index.css", import.meta.url), "utf8");

/** 从 rgba(...) 字符串取 alpha；不是 rgba 返回 NaN */
function alphaOf(value: string): number {
  const m = value.trim().match(/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/);
  return m ? Number(m[1]) : Number.NaN;
}

describe("Porcelain 编辑器主题 · 选区可见性", () => {
  it("浅色主题的 --active-line 必须是半透明（不透明行背景会盖住 z-index -2 的选区层）", () => {
    const first = INDEX_CSS.match(/--active-line:\s*([^;]+);/);
    expect(first, "index.css 应定义 --active-line").toBeTruthy();
    const alpha = alphaOf(first![1]);
    expect(Number.isNaN(alpha), `--active-line 必须是 rgba，实际：${first![1].trim()}`).toBe(false);
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThan(0.2);
  });

  it("porcelainTheme 的 .cm-activeLine 同样使用半透明底", () => {
    const start = THEME_SRC.indexOf('".cm-activeLine"');
    expect(start, "主题应包含 .cm-activeLine").toBeGreaterThan(-1);
    const bg = THEME_SRC.slice(start).match(/backgroundColor:\s*"([^"]+)"/)?.[1] ?? "";
    const alpha = alphaOf(bg);
    expect(Number.isNaN(alpha), `.cm-activeLine 必须是 rgba，实际：${bg}`).toBe(false);
    expect(alpha).toBeLessThan(0.2);
  });

  it("选区颜色跟随主题令牌 --selection（强调色/皮肤切换时同步）", () => {
    expect(THEME_SRC).toContain('backgroundColor: "var(--selection) !important"');
    // 不能再写死具体色值（曾经写死 14% 钴蓝，与运行时强调色脱节）
    expect(THEME_SRC).not.toMatch(/\.cm-selectionBackground[^}]*rgba\(37, 99, 235/);
  });
});
