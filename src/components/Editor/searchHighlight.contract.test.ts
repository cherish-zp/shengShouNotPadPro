// @vitest-environment happy-dom
// 搜索命中的两级可见性契约。
//
// 背景：一次搜索 200 多个命中时，当前项与其余项只差一个 alpha 档（0.3 → 0.5），
// 同一色相、同一亮度区间的两片底色在浅色画布上根本分不出来——用户「看不出现在停在哪」。
// 现在的契约：
//   1) 其余命中退成安静的一层底色（alpha ≤ 0.16），几十上百个同时亮起也不糊住代码；
//   2) 当前项明显更亮（alpha ≥ 0.25 且至少是其余项的两倍）；
//   3) 当前项再叠一圈强调色描边——颜色不够分的时候，靠轮廓一眼锁定。
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new NodeURL(p, import.meta.url), "utf8");
const EDITOR_SRC = read("./CodeEditor.tsx");
const INDEX_CSS = read("../../index.css");
const STARRY_CSS = read("../../skins/starryFlow.css");

/** 取 `--name: value;` 的全部取值（按文件出现顺序：:root → .dark） */
function tokenValues(css: string, name: string): string[] {
  return [...css.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());
}

/** rgba(r, g, b, a) 或 rgb(r g b / a)；没有 alpha 通道视为 1 */
function alphaOf(value: string): number {
  const modern = value.match(/^rgb\(\s*[\d.]+\s+[\d.]+\s+[\d.]+\s*\/\s*([\d.]+)\s*\)$/);
  if (modern) return Number(modern[1]);
  const legacy = value.match(/^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*([\d.]+))?\s*\)$/);
  if (legacy) return legacy[1] === undefined ? 1 : Number(legacy[1]);
  return Number.NaN;
}

/** 一套主题里的 [其余命中, 当前命中] alpha */
function pairOf(css: string, nth: number): [number, number] {
  const plain = tokenValues(css, "hl-search-match")[nth];
  const selected = tokenValues(css, "hl-search-match-selected")[nth];
  expect(plain, `--hl-search-match 第 ${nth + 1} 处应存在`).toBeTruthy();
  expect(selected, `--hl-search-match-selected 第 ${nth + 1} 处应存在`).toBeTruthy();
  return [alphaOf(plain), alphaOf(selected)];
}

function expectTwoLevels(css: string, nth: number, label: string) {
  const [plain, selected] = pairOf(css, nth);
  expect(Number.isNaN(plain) || Number.isNaN(selected), `${label}：取值需带 alpha`).toBe(false);
  expect(plain, `${label}：其余命中必须安静（alpha ≤ 0.16），否则上百个命中会糊满整屏`).toBeLessThanOrEqual(0.16);
  expect(selected, `${label}：当前命中要明显更亮（alpha ≥ 0.25）`).toBeGreaterThanOrEqual(0.25);
  expect(selected, `${label}：当前命中至少是其余项的两倍`).toBeGreaterThanOrEqual(plain * 2);
}

describe("搜索命中 · 当前项必须一眼可辨", () => {
  it("浅色（默认 / 少女粉继承）两级：安静底 + 明显更亮的当前项", () => {
    expectTwoLevels(INDEX_CSS, 0, "浅色 :root");
  });

  it("深色两级：同样安静底 + 明显更亮的当前项", () => {
    expectTwoLevels(INDEX_CSS, 1, "深色 .dark");
  });

  it("星夜流心两级：同样安静底 + 明显更亮的当前项", () => {
    expectTwoLevels(STARRY_CSS, 0, "星夜流心");
  });

  it("当前项叠一圈强调色描边（颜色不够分时靠轮廓锁定）", () => {
    const rule = EDITOR_SRC.match(/\.cm-searchMatch\.cm-searchMatch-selected":\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule, "主题里应有 .cm-searchMatch.cm-searchMatch-selected 规则").toBeTruthy();
    expect(rule).toMatch(/outline:\s*"[^"]*var\(--accent\)/);
    // 描边不能推挤文字：outline 不参与布局，offset 往内收 1px
    expect(rule).toMatch(/outlineOffset:\s*"-1px"/);
  });
});
