import React, { useState, useRef, useEffect, useMemo } from "react";
import { X, ChevronUp, ChevronDown, Regex, CaseSensitive, Replace, ReplaceAll } from "lucide-react";
import { EditorSelection } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useSearchStore } from "@/store/searchStore";
import { useTabStore } from "@/store/tabStore";
import { useEditorStore } from "@/store/editorStore";
import { computeMatches, matchIndexAtOrAfter } from "@/utils/searchMatches";
import { setSearchMatches } from "@/utils/cm/searchHighlight";
import { useStarrySkin } from "@/hooks/useStarrySkin";
import { useRipple } from "@/components/Common/Ripple";

/**
 * 查找栏图标按钮。星夜流心：挂 sf-icon-btn + 点击光波——悬停发光 / 按下缩放 / focus 光环由类提供，
 * 不再内联文字色 / 底色；开启中的开关加 sf-active。其它皮肤保持原样
 * （开关 = 强调色字 + 悬停底；普通按钮 = 灰蓝字、无底色）。
 */
function IconBtn({ title, onClick, on, children }: {
  title: string;
  onClick: () => void;
  /** 开关钮：on = 是否开启；不传 = 普通按钮（没有开启态） */
  on?: boolean;
  children: React.ReactNode;
}) {
  const starry = useStarrySkin();
  const ripple = useRipple(starry);
  const style: React.CSSProperties =
    on === undefined
      ? {
          padding: 4, borderRadius: 4,
          color: starry ? undefined : "var(--text-secondary)",
          cursor: "pointer",
        }
      : {
          padding: 4, borderRadius: 4,
          color: starry ? undefined : on ? "var(--accent)" : "var(--text-secondary)",
          background: starry ? undefined : on ? "var(--bg-hover)" : "transparent",
          cursor: "pointer",
        };
  return (
    <button
      className={starry ? (on ? "sf-icon-btn sf-active" : "sf-icon-btn") : undefined}
      onPointerDown={starry ? ripple.onPointerDown : undefined}
      onClick={onClick}
      title={title}
      style={style}
    >
      {children}
      {ripple.layer}
    </button>
  );
}

export default function FindReplace() {
  const { isOpen, mode, query, replaceQuery, caseSensitive, useRegex,
    closeSearch, setQuery, setReplaceQuery, toggleCaseSensitive, toggleRegex } = useSearchStore();
  // 星夜流心：面板挂 sf-glass-card sf-enter、输入框挂 sf-input，并去掉会盖住类样式的内联值
  const starry = useStarrySkin();
  const activeTabId = useTabStore((s) => s.activeTabId);
  const tabs = useTabStore((s) => s.tabs);
  const updateContent = useTabStore((s) => s.updateContent);
  const editorView = useEditorStore((s) => s.editorView);
  const inputRef = useRef<HTMLInputElement>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const activeTab = tabs.find((t) => t.id === activeTabId);

  // 内容变化走 200ms 防抖：击键时不立刻全量正则扫描；
  // 搜索词 / 开关变化仍即时（用当前已防抖的内容立即重算）
  const activeContent = activeTab?.content ?? "";
  const [debouncedContent, setDebouncedContent] = useState(activeContent);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedContent(activeContent), 200);
    return () => clearTimeout(timer);
  }, [activeContent]);

  // 计算所有匹配项（纯函数，位置为文档内绝对偏移）
  const matches = useMemo(() => {
    if (!activeTab || !query) return [];
    return computeMatches(debouncedContent, query, { caseSensitive, useRegex });
    // 依赖用 activeTabId 而非 activeTab：内容更新会替换 tab 对象引用，
    // 依赖对象本身会让防抖失效（内容重算只由 debouncedContent 驱动）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, caseSensitive, useRegex, debouncedContent, activeTabId]);

  const currentMatch = matches[currentIndex];

  // 当搜索框打开时聚焦
  useEffect(() => {
    if (isOpen) setTimeout(() => inputRef.current?.focus(), 50);
  }, [isOpen]);

  /**
   * 把编辑器光标移到第 index 个匹配的起点，并居中滚动到可见区域。
   *
   * 只移动光标、不选中整段匹配：选中会让 highlightSelectionMatches 把文中其余
   * 同名片段也点亮，反而分不清「当前」；光标落点与面板的「第 C 列」逐字对齐。
   * 这里也不调用 view.focus()——焦点必须留在搜索框，否则下一次 ⏎ 会落空。
   */
  const reveal = (index: number) => {
    const view = editorView;
    const match = matches[index];
    if (!view || !match) return;
    const from = Math.min(match.from, view.state.doc.length);
    view.dispatch({
      selection: { anchor: from, head: from },
      effects: EditorView.scrollIntoView(from, { y: "center" }),
    });
  };

  // 查询 / 开关变化：从编辑器光标处向后取第一个匹配（到尾部则环绕回第 1 个），
  // 并滚动到该处——这样「第几个」是从你读到的地方算起，而不是永远从文件头数。
  // 只随查询条件重新定位；内容防抖重算不打断用户在编辑器里正在敲的位置。
  useEffect(() => {
    const pos = editorView ? editorView.state.selection.main.head : 0;
    const index = matchIndexAtOrAfter(matches, pos);
    setCurrentIndex(index < 0 ? 0 : index);
    if (index >= 0) reveal(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, caseSensitive, useRegex]);

  // 匹配结果收缩时把计数拉回有效范围
  useEffect(() => {
    if (matches.length === 0) {
      if (currentIndex !== 0) setCurrentIndex(0);
    } else if (currentIndex >= matches.length) {
      setCurrentIndex(0);
    }
  }, [matches, currentIndex]);

  // 查询高亮：这里只推装饰（标记全部匹配 + 当前一项加深）。
  // 光标移动由上面的 reveal 单独负责——装饰推送不会碰选区，避免每次内容重算都拽走光标。
  useEffect(() => {
    if (!editorView) return;
    setSearchMatches(
      editorView,
      matches.map((m, i) => ({ from: m.from, to: m.to, selected: i === currentIndex }))
    );
  }, [matches, currentIndex, editorView]);

  // 面板卸载（关闭搜索）时清掉编辑器里的查询高亮
  const editorViewRef = useRef(editorView);
  editorViewRef.current = editorView;
  useEffect(() => () => {
    if (editorViewRef.current) setSearchMatches(editorViewRef.current, []);
  }, []);

  const nextMatch = () => {
    if (matches.length === 0) return;
    const index = (currentIndex + 1) % matches.length;
    setCurrentIndex(index);
    reveal(index);
  };

  const prevMatch = () => {
    if (matches.length === 0) return;
    const index = currentIndex <= 0 ? matches.length - 1 : currentIndex - 1;
    setCurrentIndex(index);
    reveal(index);
  };

  const handleClose = () => {
    closeSearch();
    if (editorView) editorView.focus();
  };

  if (!isOpen || mode === "global") return null;

  const handleReplace = () => {
    if (!editorView || !activeTab || matches.length === 0) return;
    const match = matches[currentIndex];
    if (!match) return;

    editorView.dispatch({
      changes: { from: match.from, to: match.to, insert: replaceQuery },
      selection: EditorSelection.single(match.from + replaceQuery.length),
    });
    // 更新 tab 内容
    updateContent(activeTabId!, editorView.state.doc.toString());
  };

  const handleReplaceAll = () => {
    if (!editorView || !activeTab || matches.length === 0) return;
    // 从后往前替换，避免位置错位
    const changes = matches.map((m) => ({ from: m.from, to: m.to, insert: replaceQuery }));
    editorView.dispatch({ changes });
    updateContent(activeTabId!, editorView.state.doc.toString());
  };

  return (
    <div
      className={starry ? "sf-glass-card sf-enter" : undefined}
      style={{
        display: "flex", flexDirection: "column", gap: 4, padding: "8px 12px",
        background: starry ? undefined : "var(--bg-secondary)", borderBottom: starry ? undefined : "1px solid var(--border)",
        animation: starry ? undefined : "slideDown 0.15s ease",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <input
          ref={inputRef}
          className={starry ? "sf-input" : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) prevMatch();
              else nextMatch();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              handleClose();
            }
          }}
          placeholder="搜索..."
          style={{
            flex: 1, padding: "4px 8px", fontSize: 13,
            background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
            borderRadius: 6, color: starry ? undefined : "var(--text-primary)", outline: "none",
          }}
        />
        <IconBtn title="区分大小写" on={caseSensitive} onClick={toggleCaseSensitive}>
          <CaseSensitive size={16} />
        </IconBtn>
        <IconBtn title="正则表达式" on={useRegex} onClick={toggleRegex}>
          <Regex size={16} />
        </IconBtn>
        <span
          role="status"
          aria-live="polite"
          style={{
            fontSize: 12,
            color: matches.length > 0 ? "var(--text-primary)" : "var(--text-tertiary, var(--text-secondary))",
            minWidth: 64,
            textAlign: "center",
            // 等宽数字：从 9 跳到 10 时不左右抖动
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {query
            ? (matches.length > 0
                ? `${currentIndex + 1} / ${matches.length}`
                : "无匹配")
            : ""}
        </span>
        <IconBtn title="上一个 (⇧⏎)" onClick={prevMatch}>
          <ChevronUp size={16} />
        </IconBtn>
        <IconBtn title="下一个 (⏎)" onClick={nextMatch}>
          <ChevronDown size={16} />
        </IconBtn>
        <IconBtn title="关闭 (Esc)" onClick={handleClose}>
          <X size={16} />
        </IconBtn>
      </div>

      {mode === "replace" && (
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <input
            className={starry ? "sf-input" : undefined}
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="替换为..."
            style={{
              flex: 1, padding: "4px 8px", fontSize: 13,
              background: starry ? undefined : "var(--bg-primary)", border: starry ? undefined : "1px solid var(--border)",
              borderRadius: 6, color: starry ? undefined : "var(--text-primary)", outline: "none",
            }}
          />
          <IconBtn title="替换当前" onClick={handleReplace}>
            <Replace size={16} />
          </IconBtn>
          <IconBtn title="全部替换" onClick={handleReplaceAll}>
            <ReplaceAll size={16} />
          </IconBtn>
        </div>
      )}

      {/* 位置行：总数 / 第几个 / 行 / 列——四个数字各司其职，等宽对齐，跳号不抖 */}
      {currentMatch && (
        <div
          data-testid="find-position"
          title={`共 ${matches.length} 个匹配，当前第 ${currentIndex + 1} 个，位于第 ${currentMatch.line} 行第 ${currentMatch.col} 列`}
          style={{
            fontSize: 11,
            lineHeight: "16px",
            color: "var(--text-secondary)",
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          共 {matches.length} 个匹配 · 第 {currentIndex + 1} 个 · 第 {currentMatch.line} 行 · 第 {currentMatch.col} 列
        </div>
      )}
    </div>
  );
}
