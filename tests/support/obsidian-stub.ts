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
