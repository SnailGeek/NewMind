/**
 * Obsidian 对 HTMLElement 的扩展方法（createEl/empty/addClass……）在浏览器里由 Obsidian 注入，
 * jsdom 没有。这里按官方语义补一份最小实现，供视图测试使用。
 */
type ChildSpec = {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean>;
  href?: string;
  title?: string;
  type?: string;
  placeholder?: string;
  value?: string;
};

let installed = false;

function applySpec(el: Element, spec?: ChildSpec | string): void {
  if (typeof spec === "string") {
    el.className = spec;
    return;
  }
  if (!spec) return;
  if (spec.cls) el.setAttribute("class", Array.isArray(spec.cls) ? spec.cls.join(" ") : spec.cls);
  if (spec.text !== undefined) el.textContent = spec.text;
  if (spec.attr) {
    for (const [name, value] of Object.entries(spec.attr)) el.setAttribute(name, String(value));
  }
  if (spec.href !== undefined) el.setAttribute("href", spec.href);
  if (spec.title !== undefined) el.setAttribute("title", spec.title);
  if (spec.type !== undefined) el.setAttribute("type", spec.type);
  if (spec.placeholder !== undefined) el.setAttribute("placeholder", spec.placeholder);
  if (spec.value !== undefined) (el as HTMLInputElement).value = spec.value;
}

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

export function installDomHelpers(): void {
  if (installed) return;
  installed = true;

  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;

  proto.empty = function empty(this: Element): void {
    this.replaceChildren();
  };
  proto.addClass = function addClass(this: Element, ...classes: string[]): void {
    this.classList.add(...classes);
  };
  proto.removeClass = function removeClass(this: Element, ...classes: string[]): void {
    this.classList.remove(...classes);
  };
  proto.toggleClass = function toggleClass(this: Element, cls: string, value: boolean): void {
    this.classList.toggle(cls, value);
  };
  proto.setText = function setText(this: Element, text: string): void {
    this.textContent = text;
  };
  proto.createEl = function createEl(this: Element, tag: string, spec?: ChildSpec | string): HTMLElement {
    const el = document.createElement(tag);
    applySpec(el, spec);
    this.appendChild(el);
    return el;
  };
  proto.createDiv = function createDiv(this: Element, spec?: ChildSpec | string): HTMLDivElement {
    return (this as HTMLElement).createEl("div", spec) as HTMLDivElement;
  };
  proto.createSpan = function createSpan(this: Element, spec?: ChildSpec | string): HTMLSpanElement {
    return (this as HTMLElement).createEl("span", spec) as HTMLSpanElement;
  };
  proto.createSvg = function createSvg(this: Element, tag: string, spec?: ChildSpec | string): SVGElement {
    const el = document.createElementNS(SVG_NAMESPACE, tag);
    applySpec(el, spec);
    this.appendChild(el);
    return el as SVGElement;
  };
}
