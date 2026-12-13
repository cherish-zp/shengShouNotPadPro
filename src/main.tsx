import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
// 高级白 Porcelain 面层（默认浅色基座；深色/皮肤类不匹配时自然退出）
import "./styles/theme-porcelain.css";
// 星夜流心皮肤的统一视觉系统：必须排在 index.css 之后（与 .dark 同特异性，靠后者覆盖）
import "./skins/starryFlow.css";

/**
 * 启动期兜底错误面板。
 *
 * 此前任何运行时异常（React 渲染抛错 / 模块求值失败）都会让整棵树卸载，
 * 用户只看到一片黑屏，无从判断原因。这里用原生 DOM 把首个错误直接铺到屏幕上，
 * 并把错误文本写进 document.title，便于「截图 + 读标题」定位。
 */
function showFatal(label: string, detail: string): void {
  try {
    document.title = `崩溃: ${detail.slice(0, 120)}`;
    let el = document.getElementById("__fatal");
    if (!el) {
      el = document.createElement("pre");
      el.id = "__fatal";
      el.setAttribute(
        "style",
        [
          "position:fixed", "inset:0", "z-index:2147483647", "margin:0",
          "padding:24px", "overflow:auto", "background:#fff",
          "color:#b42318", "font:12px/1.6 ui-monospace,Menlo,monospace",
          "white-space:pre-wrap", "word-break:break-all",
        ].join(";")
      );
      document.body.appendChild(el);
    }
    el.textContent = `${label}\n\n${detail}`;
  } catch {
    /* 兜底自身失败也不能再抛 */
  }
}

window.addEventListener("error", (e) => {
  showFatal("运行时错误", `${e.message}\n${e.filename}:${e.lineno}:${e.colno}\n${(e.error && e.error.stack) || ""}`);
});
// 未处理的 Promise 拒绝通常是可恢复的（如 Tauri 命令被 ACL 拒绝），
// 不能铺满全屏盖住界面——只写进标题与右下角提示条，便于取证
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { stack?: string; message?: string } | undefined;
  const detail = `${r?.message ?? String(e.reason)}\n${r?.stack ?? ""}`;
  console.warn("[unhandledrejection]", detail);
  try {
    document.title = `拒绝: ${detail.slice(0, 80)}`;
    if (!document.getElementById("__reject")) {
      const tip = document.createElement("div");
      tip.id = "__reject";
      tip.setAttribute(
        "style",
        [
          "position:fixed", "right:12px", "bottom:12px", "z-index:2147483646",
          "max-width:520px", "padding:8px 10px", "border-radius:8px",
          "background:rgba(255,255,255,.96)", "color:#b42318",
          "border:1px solid #fecaca", "font:11px/1.5 ui-monospace,Menlo,monospace",
          "white-space:pre-wrap", "word-break:break-all", "pointer-events:none",
        ].join(";")
      );
      document.body.appendChild(tip);
    }
    const tip = document.getElementById("__reject");
    if (tip) tip.textContent = "未处理的 Promise 拒绝：" + detail.slice(0, 300);
  } catch {
    /* 兜底自身失败也不能再抛 */
  }
});

/** React 渲染错误边界：子树抛错时展示错误而非卸载成黑屏 */
class FatalBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    showFatal("React 渲染错误", `${error.message}\n${error.stack ?? ""}\n\n组件栈：\n${info.componentStack ?? ""}`);
  }
  render() {
    // 错误面板由 showFatal 直接铺满全屏，这里只渲染空容器
    return this.state.error ? null : this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <FatalBoundary>
      <App />
    </FatalBoundary>
  </React.StrictMode>
);
