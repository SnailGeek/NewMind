import { Keymap, MarkdownRenderer, type App, type Component } from "obsidian";

/**
 * 用 Obsidian 官方渲染器渲染备注 Markdown。
 * sourcePath 传当前图文件路径，[[双链]]、![[嵌入]] 与相对路径才能按 vault 语义解析；
 * component 由调用方（Modal / 视图）管理生命周期，关闭时统一卸载。
 * 注意：渲染器只把内容追加到 el，不会清空，也不处理取消；调用方先 el.empty() 并串行调用。
 */
export async function renderNoteMarkdown(
  app: App,
  markdown: string,
  el: HTMLElement,
  sourcePath: string,
  component: Component,
): Promise<void> {
  el.empty();
  try {
    await MarkdownRenderer.render(app, markdown, el, sourcePath, component);
  } catch {
    el.empty();
    el.createEl("p", {
      cls: "newmind-note-render-error",
      text: "预览渲染失败；保存时仍会保留 Markdown 原文。",
    });
  }
}

/**
 * 让渲染结果里的内部链接（[[双链]] / 相对链接 / 嵌入里的链接）在弹窗中可点击打开。
 * Obsidian 核心只为 Markdown 预览视图注册链接处理器，Modal 中的普通容器必须自行接管；
 * 注册交给 component，随弹窗关闭自动卸载。
 */
export function bindNoteLinkHandling(
  app: App,
  container: HTMLElement,
  sourcePath: () => string,
  component: Component,
): void {
  component.registerDomEvent(container, "click", (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest("a");
    if (!anchor || !anchor.classList.contains("internal-link")) return;
    const href = anchor.getAttribute("data-href") ?? anchor.getAttribute("href") ?? "";
    if (href === "") return;
    event.preventDefault();
    event.stopPropagation();
    void app.workspace.openLinkText(href, sourcePath(), Keymap.isModEvent(event));
  });
}
