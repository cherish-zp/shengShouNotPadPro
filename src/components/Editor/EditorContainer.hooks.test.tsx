// @vitest-environment happy-dom
// EditorContainer 的 Hook 顺序守卫。
//
// 背景：分屏滚动同步新增的 useRef / useCallback / useEffect 曾写在「空状态提前 return」之后，
// 导致「无标签 → 有标签」时 Hook 数量变化，React 抛 #310 并卸载整棵树 —— 启动时先渲染空状态、
// 随后恢复便签，必然命中，表现为整窗黑屏。这两个用例把这个约束钉死。
import { readFileSync } from "node:fs";
// happy-dom 环境下全局 URL 不是 Node 的 URL，读文件要显式用 node:url
import { URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = readFileSync(new NodeURL("./EditorContainer.tsx", import.meta.url), "utf8");

/** 组件体内第一个「空状态提前 return」的位置 */
function earlyReturnIndex(): number {
  const idx = SRC.indexOf("if (!activeTabId || tabs.length === 0)");
  expect(idx, "未找到空状态提前 return").toBeGreaterThan(-1);
  return idx;
}

/** 所有 Hook 调用的位置（排除 import 与注释行里的同名文本） */
function hookCallIndexes(): Array<{ name: string; index: number }> {
  const re = /\buse(State|Ref|Effect|Callback|Memo|Reducer|Context|LayoutEffect|ImperativeHandle)\s*[<(]/g;
  const out: Array<{ name: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(SRC))) {
    const lineStart = SRC.lastIndexOf("\n", m.index) + 1;
    const line = SRC.slice(lineStart, SRC.indexOf("\n", m.index));
    if (line.trimStart().startsWith("import ") || line.trimStart().startsWith("//")) continue;
    out.push({ name: m[0].replace(/[<(]$/, "").trim(), index: m.index });
  }
  return out;
}

describe("EditorContainer · Hook 顺序守卫（防 React #310 黑屏）", () => {
  it("所有 Hook 调用都位于「空状态提前 return」之前", () => {
    const ret = earlyReturnIndex();
    const after = hookCallIndexes().filter((h) => h.index > ret);
    expect(
      after.map((h) => h.name),
      `以下 Hook 在提前 return 之后调用（会导致 Hook 数量不一致）：${after.map((h) => h.name).join(", ")}`
    ).toEqual([]);
  });

  it("分屏滚动同步的三个 Hook 已上移（previewRef 出现在提前 return 之前）", () => {
    const refIdx = SRC.indexOf("const previewRef = useRef");
    expect(refIdx).toBeGreaterThan(-1);
    expect(refIdx).toBeLessThan(earlyReturnIndex());
    // 只保留一份实现（曾经在 return 后重复一份）
    expect(SRC.split("const previewRef = useRef").length - 1).toBe(1);
  });
});
