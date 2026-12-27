/**
 * 供 Node/jsdom 测试使用的 obsidian 模块替身。
 * 只覆盖 NewMind 实际用到的 API 表面，行为与官方语义保持接近（尤其是
 * TextFileView 的 data/setViewData/save 生命周期与 Vault.process 的原子读改写）。
 */
import { installDomHelpers } from "./dom-helpers";

export type App = any;
export type WorkspaceLeaf = any;
export type TAbstractFile = any;

export class Component {
  private disposers: Array<() => void> = [];

  register(callback: () => void): void {
    this.disposers.push(callback);
  }

  registerDomEvent(
    target: EventTarget,
    type: string,
    callback: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, callback, options);
    this.disposers.push(() => target.removeEventListener(type, callback, options));
  }

  registerEvent(): void {}

  addChild<T>(child: T): T {
    return child;
  }

  onload(): void {}

  onunload(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }

  load(): void {}

  unload(): void {
    this.onunload();
  }
}

export class Events {
  on(): { id: string } {
    return { id: "stub" };
  }

  offref(): void {}

  trigger(): void {}
}

export class TFile {
  path: string;
  name: string;
  basename: string;
  extension: string;
  stat = { ctime: 0, mtime: 0, size: 0 };

  constructor(path = "未命名.md") {
    this.path = path;
    this.name = path.split("/").pop() ?? path;
    this.basename = this.name.replace(/\.[^.]+$/, "");
    this.extension = this.name.includes(".") ? this.name.slice(this.name.lastIndexOf(".") + 1) : "";
  }
}

export class View extends Component {
  app: App;
  leaf: WorkspaceLeaf;
  containerEl: HTMLElement;
  contentEl: HTMLElement;

  constructor(leaf: WorkspaceLeaf) {
    super();
    installDomHelpers();
    this.leaf = leaf;
    this.app = leaf.app;
    this.containerEl = document.createElement("div");
    this.contentEl = document.createElement("div");
    this.containerEl.appendChild(this.contentEl);
  }

  getViewType(): string {
    return "stub";
  }

  getDisplayText(): string {
    return "stub";
  }

  getIcon(): string {
    return "file";
  }

  async onOpen(): Promise<void> {}

  async onClose(): Promise<void> {}

  getState(): Record<string, unknown> {
    return {};
  }

  async setState(): Promise<void> {}
}

export class TextFileView extends View {
  data = "";
  file: TFile | null = null;
  saveRequests = 0;

  requestSave(): void {
    this.saveRequests += 1;
  }

  getViewData(): string {
    return this.data;
  }

  setViewData(_data: string, _clear: boolean): void {}

  clear(): void {}

  async save(_clear?: boolean): Promise<void> {}

  async onLoadFile(file: TFile): Promise<void> {
    this.file = file;
    this.data = await this.app.vault.read(file);
    this.setViewData(this.data, false);
  }

  async onUnloadFile(): Promise<void> {
    this.clear();
    this.file = null;
  }
}

export class MarkdownView extends View {
  file: TFile | null = null;
}

function stubEscapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stubInline(source: string): string {
  const htmlTag = /<\/?(?:strong|em|u|s|del|br|span|code)(?:\s[^>]*)?>/gi;
  const parts: string[] = [];
  let cursor = 0;
  const renderText = (text: string): string => {
    let out = stubEscapeHtml(text);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(
      /!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
      (_match, target: string, alias: string | undefined) =>
        `<span class="internal-embed" data-src="${target}">${alias ?? target}</span>`,
    );
    out = out.replace(
      /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
      (_match, target: string, alias: string | undefined) =>
        `<a class="internal-link" data-href="${target}" href="${target}">${alias ?? target}</a>`,
    );
    out = out.replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      '<a class="external-link" href="$2">$1</a>',
    );
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    return out;
  };
  let match: RegExpExecArray | null;
  while ((match = htmlTag.exec(source)) !== null) {
    parts.push(renderText(source.slice(cursor, match.index)));
    parts.push(match[0]);
    cursor = match.index + match[0].length;
  }
  parts.push(renderText(source.slice(cursor)));
  return parts.join("");
}

function stubMarkdownToHtml(markdown: string): string {
  const out: string[] = [];
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let inCode = false;
  let codeLines: string[] = [];
  let list: "ul" | "ol" | null = null;
  const closeList = (): void => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (!inCode) {
        closeList();
        inCode = true;
        codeLines = [];
      } else {
        inCode = false;
        out.push(`<pre><code>${stubEscapeHtml(codeLines.join("\n"))}</code></pre>`);
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (line.trim() === "") {
      closeList();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1]!.length;
      out.push(`<h${level}>${stubInline(heading[2]!)}</h${level}>`);
      continue;
    }
    const unordered = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (unordered) {
      if (list !== "ul") {
        closeList();
        out.push("<ul>");
        list = "ul";
      }
      out.push(`<li>${stubInline(unordered[1]!)}</li>`);
      continue;
    }
    const ordered = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (ordered) {
      if (list !== "ol") {
        closeList();
        out.push("<ol>");
        list = "ol";
      }
      out.push(`<li>${stubInline(ordered[1]!)}</li>`);
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      closeList();
      out.push(`<blockquote>${stubInline(quote[1]!)}</blockquote>`);
      continue;
    }
    closeList();
    out.push(`<p>${stubInline(line)}</p>`);
  }
  closeList();
  return out.join("");
}

/** 备注渲染用最小替身：记录调用并按 Obsidian 的 `markdown-rendered` 结构输出基本 HTML。 */
export class MarkdownRenderer {
  static calls: Array<{ markdown: string; el: HTMLElement; sourcePath: string; component: unknown }> = [];

  static reset(): void {
    MarkdownRenderer.calls = [];
  }

  static async render(
    _app: unknown,
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: unknown,
  ): Promise<void> {
    MarkdownRenderer.calls.push({ markdown, el, sourcePath, component });
    const root = document.createElement("div");
    root.className = "markdown-rendered";
    root.setAttribute("data-markdown-source", markdown);
    root.innerHTML = stubMarkdownToHtml(markdown);
    el.appendChild(root);
  }

  static async renderMarkdown(
    markdown: string,
    el: HTMLElement,
    sourcePath: string,
    component: unknown,
  ): Promise<void> {
    return MarkdownRenderer.render(null, markdown, el, sourcePath, component);
  }
}

export class Modal {
  app: App;
  containerEl: HTMLElement;
  modalEl: HTMLElement;
  titleEl: HTMLElement;
  contentEl: HTMLElement;

  constructor(app: App) {
    installDomHelpers();
    this.app = app;
    this.containerEl = document.createElement("div");
    this.containerEl.className = "modal-container";
    this.modalEl = document.createElement("div");
    this.modalEl.className = "modal";
    this.titleEl = document.createElement("div");
    this.contentEl = document.createElement("div");
    this.modalEl.append(this.titleEl, this.contentEl);
    this.containerEl.appendChild(this.modalEl);
    document.body.appendChild(this.containerEl);
  }

  setTitle(title: string): this {
    this.titleEl.textContent = title;
    return this;
  }

  open(): void {
    this.onOpen();
  }

  close(): void {
    this.onClose();
    this.containerEl.remove();
  }

  onOpen(): void {}

  onClose(): void {}
}

export class Setting {
  private container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  setName(): this {
    return this;
  }

  setDesc(): this {
    return this;
  }

  setClass(cls: string): this {
    this.container.addClass(cls);
    return this;
  }

  addTextArea(callback: (component: any) => void): this {
    const inputEl = document.createElement("textarea");
    this.container.appendChild(inputEl);
    callback({
      inputEl,
      setValue: (value: string) => {
        inputEl.value = value;
        return this;
      },
      setPlaceholder: () => this,
      onChange: (handler: (value: string) => void) => {
        inputEl.addEventListener("input", () => handler(inputEl.value));
        return this;
      },
    });
    return this;
  }

  addButton(callback: (component: any) => void): this {
    const buttonEl = document.createElement("button");
    this.container.appendChild(buttonEl);
    const component = {
      buttonEl,
      setButtonText: (text: string) => {
        buttonEl.textContent = text;
        return component;
      },
      setCta: () => component,
      onClick: (handler: () => void) => {
        buttonEl.addEventListener("click", handler);
        return component;
      },
    };
    callback(component);
    return this;
  }
}

export class Notice {
  static messages: string[] = [];

  constructor(public message: string) {
    Notice.messages.push(message);
  }
}

export class Menu {
  addItem(): this {
    return this;
  }

  addSeparator(): this {
    return this;
  }
}

export function setIcon(el: HTMLElement, icon: string): void {
  el.setAttribute("data-icon", icon);
}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, "");
}

export function debounce<T extends (...args: any[]) => void>(callback: T): T {
  return callback;
}

export const Platform = { isMacOS: true, isDesktop: true, isMobile: false };

export class Keymap {
  static isModEvent(evt?: MouseEvent | KeyboardEvent | null): boolean {
    if (!evt) return false;
    if (evt.ctrlKey || evt.metaKey) return true;
    return "button" in evt && evt.button === 1;
  }
}

export class Plugin extends Component {
  app: App;
  manifest = { id: "newmind", version: "0.1.0" };
  views: Array<{ type: string; creator: (leaf: unknown) => unknown }> = [];
  commands: Array<Record<string, unknown>> = [];
  ribbonIcons: Array<{ icon: string; title: string; callback: () => void }> = [];

  constructor(app: App, manifest?: { version?: string }) {
    super();
    this.app = app;
    if (manifest?.version) this.manifest.version = manifest.version;
  }

  registerView(type: string, creator: (leaf: unknown) => unknown): void {
    this.views.push({ type, creator });
  }

  addRibbonIcon(icon: string, title: string, callback: () => void): HTMLElement {
    this.ribbonIcons.push({ icon, title, callback });
    return document.createElement("div");
  }

  addCommand(command: Record<string, unknown>): Record<string, unknown> {
    this.commands.push(command);
    return command;
  }
}
