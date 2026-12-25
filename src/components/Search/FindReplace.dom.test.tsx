// @vitest-environment happy-dom
// 查找栏的「跳转」契约：
//
// 背景：搜索栏原本只改计数与高亮（v0.2.2 为避免抢焦点有意不移动光标），
// 结果按 ⏎ 翻到第 2 个匹配时，编辑器仍停在原处——状态栏「行 16」与面板
// 「第 921 行」互相矛盾，用户看不出当前到底在哪一处。
//
// 现在的契约：
//   1) ⏎ / ⇧⏎ 把编辑器光标移到该匹配的起点并居中滚动（搜索框保持焦点，否则连续回车会断）；
//   2) 打开搜索 / 改查询时，从编辑器光标处向后取第一个匹配（没有则环绕到第 1 个）；
//   3) 面板明确写出「共 N 个匹配 · 第 k 个 · 第 L 行 · 第 C 列」。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import FindReplace from "./FindReplace";
import { useSearchStore } from "@/store/searchStore";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import type { Tab } from "@/types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// 3 处 foo：0（行1列1）、8（行2列5）、12（行3列1）
const CONTENT = "foo\nbar foo\nfoo tail";

const TAB: Tab = {
  id: "t1", name: "demo.txt", filePath: "/tmp/demo.txt",
  content: CONTENT, language: "plaintext", encoding: "UTF-8",
  lineEnding: "LF", indentSize: 2, indentType: "spaces", dirty: false, createdAt: 1,
};

/** 只实现 FindReplace 用到的部分：state.doc / state.selection / dispatch / focus */
function makeFakeView(cursor = 0) {
  const dispatch = vi.fn();
  const focus = vi.fn();
  const view = {
    state: {
      doc: { length: CONTENT.length, toString: () => CONTENT },
      selection: { main: { anchor: cursor, head: cursor } },
    },
    dispatch,
    focus,
    scrollDOM: {},
  };
  return { view, dispatch, focus };
}

/** 只取「移动光标」的那几次 dispatch（高亮推送只有 effects，没有 selection） */
function selectionDispatches(dispatch: ReturnType<typeof vi.fn>) {
  return dispatch.mock.calls
    .map(([spec]) => spec)
    .filter((spec) => spec && spec.selection);
}

/** EditorView.scrollIntoView 的 StateEffectType（StateEffect.type 未公开导出，按运行时取值比较） */
const scrollEffectType = (EditorView.scrollIntoView(0) as unknown as { type: unknown }).type;

/** 该次 dispatch 里带的滚动效果 */
function scrollEffectOf(spec: { effects?: unknown }) {
  const effects = Array.isArray(spec.effects) ? spec.effects : [spec.effects];
  return effects.find((e) => (e as { type?: unknown } | undefined)?.type === scrollEffectType) as
    | { value?: { y?: string; range?: { anchor: number } } }
    | undefined;
}

let host: HTMLElement;
let root: Root | null = null;

function mount(el: ReactElement): HTMLElement {
  if (root) act(() => root!.unmount());
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root!.render(el);
  });
  return host;
}

async function settle() {
  for (let i = 0; i < 3; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function press(input: HTMLInputElement, key: string, init: KeyboardEventInit = {}) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
  });
}

const text = () => host.textContent ?? "";

beforeEach(() => {
  useTabStore.setState({ tabs: [{ ...TAB }], activeTabId: "t1" });
  useSearchStore.setState({
    isOpen: true, mode: "find", query: "foo",
    replaceQuery: "", caseSensitive: true, useRegex: false,
  });
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  useEditorStore.setState({ editorView: null });
});

describe("FindReplace · 跳转到匹配位置", () => {
  it("打开搜索：从光标处向后取第一个匹配，并把光标移过去（居中滚动）", async () => {
    const { view, dispatch } = makeFakeView(8); // 光标正好在第 2 个匹配起点
    useEditorStore.setState({ editorView: view as unknown as EditorView });

    mount(<FindReplace />);
    await settle();

    const moves = selectionDispatches(dispatch);
    expect(moves.length).toBeGreaterThan(0);
    const last = moves[moves.length - 1];
    expect(last.selection).toEqual({ anchor: 8, head: 8 });
    const scroll = scrollEffectOf(last);
    expect(scroll?.value?.y).toBe("center");
    expect(scroll?.value?.range?.anchor).toBe(8);
    expect(text()).toContain("2 / 3");
  });

  it("⏎ 跳到下一个匹配：光标落在该匹配起点并滚动，搜索框焦点不被抢", async () => {
    const { view, dispatch, focus } = makeFakeView(0);
    useEditorStore.setState({ editorView: view as unknown as EditorView });

    const c = mount(<FindReplace />);
    await settle();
    dispatch.mockClear();

    const input = c.querySelector("input") as HTMLInputElement;
    input.focus();
    press(input, "Enter");

    const moves = selectionDispatches(dispatch);
    expect(moves).toHaveLength(1);
    expect(moves[0].selection).toEqual({ anchor: 8, head: 8 });
    expect(scrollEffectOf(moves[0])?.value?.y).toBe("center");
    expect(text()).toContain("2 / 3");
    // 焦点必须留在搜索框（否则下一次回车不会落到输入框上）
    expect(focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
  });

  it("⇧⏎ 跳到上一个匹配：从第 1 个环绕到最后一个", async () => {
    const { view, dispatch } = makeFakeView(0);
    useEditorStore.setState({ editorView: view as unknown as EditorView });

    const c = mount(<FindReplace />);
    await settle();
    dispatch.mockClear();

    press(c.querySelector("input") as HTMLInputElement, "Enter", { shiftKey: true });

    const moves = selectionDispatches(dispatch);
    expect(moves).toHaveLength(1);
    expect(moves[0].selection).toEqual({ anchor: 12, head: 12 });
    expect(text()).toContain("3 / 3");
  });

  it("面板写出总数 / 第几个 / 行 / 列，数字用等宽数字对齐", async () => {
    const { view } = makeFakeView(0);
    useEditorStore.setState({ editorView: view as unknown as EditorView });

    const c = mount(<FindReplace />);
    await settle();

    const meta = c.querySelector('[data-testid="find-position"]') as HTMLElement;
    expect(meta).not.toBeNull();
    expect(meta.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "共 3 个匹配 · 第 1 个 · 第 1 行 · 第 1 列"
    );
    // 数字对齐：tabular-nums（跳号时不抖动）
    expect(meta.style.fontVariantNumeric).toBe("tabular-nums");
  });

  it("无匹配：只显示「无匹配」，不渲染位置行", async () => {
    useSearchStore.setState({ query: "zzz" });
    const { view } = makeFakeView(0);
    useEditorStore.setState({ editorView: view as unknown as EditorView });

    const c = mount(<FindReplace />);
    await settle();

    expect(text()).toContain("无匹配");
    expect(c.querySelector('[data-testid="find-position"]')).toBeNull();
  });
});
