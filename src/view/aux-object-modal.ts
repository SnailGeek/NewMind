import { Modal, Notice, type App } from "obsidian";
import type { LinePattern } from "../model/document";
import {
  LINE_PATTERNS,
  MAX_OBJECT_LINE_WIDTH,
  MIN_OBJECT_LINE_WIDTH,
  normalizeObjectLineWidth,
} from "../model/object-style";
import { normalizeOpaqueHexColor } from "../model/topic-style";
import {
  FONT_FAMILY_PRESETS,
  FONT_WEIGHT_PRESETS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  normalizeFontFamily,
  normalizeFontSize,
  normalizeFontWeight,
} from "../model/typography";

export type AuxObjectKind = "relationship" | "boundary" | "summary" | "callout";

export type AuxObjectStyleInput = {
  color?: string;
  fill?: string;
  width?: number;
  linePattern?: LinePattern;
  arrowStart?: boolean;
  arrowEnd?: boolean;
  textColor?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number | string;
};

export type AuxObjectEditorValue = {
  text: string;
  style: AuxObjectStyleInput;
};

export type AuxObjectEditorInitial = {
  text: string;
  style: AuxObjectStyleInput;
};

const KIND_TITLE: Record<AuxObjectKind, string> = {
  relationship: "关系线属性",
  boundary: "外框属性",
  summary: "概要属性",
  callout: "标注属性",
};

const KIND_DEFAULTS: Record<
  AuxObjectKind,
  { color: string; fill: string; textColor: string; widthLabel: string; colorLabel: string; supportsFill: boolean; supportsPattern: boolean; supportsArrows: boolean; widthInteger: boolean }
> = {
  relationship: {
    color: "#E8A33D",
    fill: "#2A2A2A",
    textColor: "#E8C27A",
    colorLabel: "线条颜色",
    widthLabel: "线宽",
    supportsFill: false,
    supportsPattern: true,
    supportsArrows: true,
    widthInteger: false,
  },
  boundary: {
    color: "#F2B804",
    fill: "#2A2A2A",
    textColor: "#F2B804",
    colorLabel: "线条颜色",
    widthLabel: "线宽",
    supportsFill: true,
    supportsPattern: true,
    supportsArrows: false,
    widthInteger: false,
  },
  summary: {
    color: "#9A9A9A",
    fill: "#2A2A2A",
    textColor: "#FFFFFF",
    colorLabel: "线条颜色",
    widthLabel: "线宽",
    supportsFill: true,
    supportsPattern: true,
    supportsArrows: false,
    widthInteger: false,
  },
  callout: {
    color: "#8C8C8C",
    fill: "#2F2F2F",
    textColor: "#FFFFFF",
    colorLabel: "边框颜色",
    widthLabel: "边框宽度",
    supportsFill: true,
    supportsPattern: false,
    supportsArrows: false,
    widthInteger: true,
  },
};

/** 辅助对象（关系线/外框/概要/标注）的文字与样式编辑弹窗；一次保存只产生一条命令。 */
export class AuxObjectModal extends Modal {
  private readonly styleState: AuxObjectStyleInput;
  private readonly syncers: Array<() => void> = [];
  private textEl: HTMLTextAreaElement | null = null;
  private resolved = false;

  constructor(
    app: App,
    private readonly kind: AuxObjectKind,
    initial: AuxObjectEditorInitial,
    private readonly onResult: (value: AuxObjectEditorValue | null) => void,
  ) {
    super(app);
    this.styleState = { ...initial.style };
    this.initialText = initial.text;
  }

  private readonly initialText: string;

  onOpen(): void {
    this.setTitle(KIND_TITLE[this.kind]);
    this.modalEl.addClass("newmind-aux-object-modal");
    this.contentEl.addClass("newmind-aux-object-content");
    const defaults = KIND_DEFAULTS[this.kind];

    const textSection = this.contentEl.createDiv({ cls: "newmind-aux-object-section" });
    textSection.createEl("label", {
      cls: "newmind-aux-object-label",
      text: this.kind === "relationship" ? "连线文字" : "文字",
    });
    this.textEl = textSection.createEl("textarea", {
      cls: "newmind-aux-object-text",
      attr: {
        rows: "2",
        placeholder: this.kind === "summary" ? "概要" : this.kind === "callout" ? "标注" : "可留空",
        "data-aux-field": "text",
      },
    });
    this.textEl.value = this.initialText;

    const styleSection = this.contentEl.createDiv({ cls: "newmind-aux-object-section" });
    styleSection.createDiv({ cls: "newmind-aux-object-heading", text: "样式" });

    this.addColorRow(styleSection, "color", defaults.colorLabel, defaults.color);
    if (defaults.supportsFill) this.addColorRow(styleSection, "fill", "填充", defaults.fill);
    this.addColorRow(styleSection, "textColor", "文字颜色", defaults.textColor);

    this.addWidthRow(styleSection, defaults.widthLabel, defaults.widthInteger);
    if (defaults.supportsPattern) this.addPatternRow(styleSection);
    if (defaults.supportsArrows) this.addArrowRows(styleSection);

    this.addFontFamilyRow(styleSection);
    this.addFontSizeRow(styleSection);
    this.addFontWeightRow(styleSection);

    const actions = this.contentEl.createDiv({ cls: "newmind-aux-object-actions" });
    const reset = actions.createEl("button", {
      cls: "newmind-aux-object-reset",
      text: "恢复默认样式",
      attr: { type: "button", "data-aux-action": "reset-style" },
    });
    reset.addEventListener("click", () => {
      for (const key of Object.keys(this.styleState)) {
        delete (this.styleState as Record<string, unknown>)[key];
      }
      for (const sync of this.syncers) sync();
    });
    const cancel = actions.createEl("button", {
      text: "取消",
      attr: { type: "button", "data-aux-action": "cancel" },
    });
    cancel.addEventListener("click", () => this.finish(null));
    const save = actions.createEl("button", {
      cls: "mod-cta",
      text: "保存",
      attr: { type: "button", "data-aux-action": "save" },
    });
    save.addEventListener("click", () => {
      const style: AuxObjectStyleInput = {};
      for (const [key, value] of Object.entries(this.styleState)) {
        if (value !== undefined) (style as Record<string, unknown>)[key] = value;
      }
      this.finish({ text: this.textEl?.value ?? "", style });
    });
    window.setTimeout(() => this.textEl?.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.resolved) {
      this.resolved = true;
      this.onResult(null);
    }
  }

  private finish(value: AuxObjectEditorValue | null): void {
    if (this.resolved) return;
    this.resolved = true;
    this.onResult(value);
    this.close();
  }

  private addColorRow(parent: HTMLElement, key: "color" | "fill" | "textColor", label: string, fallback: string): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: label });
    const input = row.createEl("input", {
      cls: "newmind-aux-object-color",
      attr: { type: "color", "aria-label": label, "data-aux-field": key },
    });
    const state = row.createSpan({ cls: "newmind-aux-object-state" });
    const clear = row.createEl("button", {
      cls: "newmind-aux-object-mini",
      text: "默认",
      attr: { type: "button", title: `清除${label}覆盖`, "data-aux-clear": key },
    });
    const sync = (): void => {
      const value = this.styleState[key];
      input.value = (value ?? fallback).toLowerCase();
      state.textContent = value ?? "默认";
    };
    input.addEventListener("change", () => {
      const value = normalizeOpaqueHexColor(input.value);
      if (value) this.styleState[key] = value;
      sync();
    });
    clear.addEventListener("click", () => {
      delete this.styleState[key];
      sync();
    });
    this.syncers.push(sync);
    sync();
  }

  private addWidthRow(parent: HTMLElement, label: string, integerOnly: boolean): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: label });
    const input = row.createEl("input", {
      cls: "newmind-aux-object-number",
      attr: {
        type: "number",
        min: integerOnly ? "1" : String(MIN_OBJECT_LINE_WIDTH),
        max: String(MAX_OBJECT_LINE_WIDTH),
        step: integerOnly ? "1" : "0.5",
        placeholder: "默认",
        "aria-label": label,
        "data-aux-field": "width",
      },
    });
    const state = row.createSpan({ cls: "newmind-aux-object-state" });
    const clear = row.createEl("button", {
      cls: "newmind-aux-object-mini",
      text: "默认",
      attr: { type: "button", title: `清除${label}覆盖`, "data-aux-clear": "width" },
    });
    const sync = (): void => {
      input.value = this.styleState.width === undefined ? "" : String(this.styleState.width);
      state.textContent = this.styleState.width === undefined ? "默认" : String(this.styleState.width);
    };
    input.addEventListener("change", () => {
      const raw = input.value.trim();
      if (raw === "") {
        delete this.styleState.width;
        sync();
        return;
      }
      const parsed = Number(raw);
      const width = integerOnly
        ? Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_OBJECT_LINE_WIDTH
          ? parsed
          : undefined
        : normalizeObjectLineWidth(parsed);
      if (width === undefined) {
        new Notice(integerOnly ? "边框宽度需为 1–12 的整数。" : `${label}需为 0.5–12 的数字。`);
        sync();
        return;
      }
      this.styleState.width = width;
      sync();
    });
    clear.addEventListener("click", () => {
      delete this.styleState.width;
      sync();
    });
    this.syncers.push(sync);
    sync();
  }

  private addPatternRow(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: "线型" });
    const select = row.createEl("select", {
      cls: "newmind-aux-object-select",
      attr: { "aria-label": "线型", "data-aux-field": "linePattern" },
    });
    select.createEl("option", { value: "", text: "默认" });
    for (const pattern of LINE_PATTERNS) {
      select.createEl("option", { value: pattern.value, text: pattern.label });
    }
    const sync = (): void => {
      select.value = this.styleState.linePattern ?? "";
    };
    select.addEventListener("change", () => {
      const value = select.value;
      if (value === "") delete this.styleState.linePattern;
      else this.styleState.linePattern = value as LinePattern;
    });
    this.syncers.push(sync);
    sync();
  }

  private addArrowRows(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row newmind-aux-object-checks" });
    for (const [key, label] of [
      ["arrowStart", "起点箭头"],
      ["arrowEnd", "终点箭头"],
    ] as const) {
      const wrapper = row.createEl("label", { cls: "newmind-aux-object-check" });
      const input = wrapper.createEl("input", {
        attr: { type: "checkbox", "data-aux-field": key },
      });
      wrapper.createSpan({ text: label });
      const sync = (): void => {
        input.checked = this.styleState[key] === true;
      };
      input.addEventListener("change", () => {
        if (input.checked) this.styleState[key] = true;
        else delete this.styleState[key];
      });
      this.syncers.push(sync);
      sync();
    }
  }

  private addFontFamilyRow(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: "字体" });
    const select = row.createEl("select", {
      cls: "newmind-aux-object-select",
      attr: { "aria-label": "字体", "data-aux-field": "fontFamily" },
    });
    select.createEl("option", { value: "", text: "默认" });
    for (const preset of FONT_FAMILY_PRESETS) {
      select.createEl("option", { value: preset.value, text: preset.label });
    }
    const sync = (): void => {
      const value = normalizeFontFamily(this.styleState.fontFamily) ?? "";
      if (value !== "" && !Array.from(select.options).some((option) => option.value === value)) {
        select.createEl("option", { value, text: `自定义 · ${value}` });
      }
      select.value = value;
    };
    select.addEventListener("change", () => {
      if (select.value === "") delete this.styleState.fontFamily;
      else this.styleState.fontFamily = select.value;
    });
    this.syncers.push(sync);
    sync();
  }

  private addFontSizeRow(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: "字号" });
    const input = row.createEl("input", {
      cls: "newmind-aux-object-number",
      attr: {
        type: "number",
        min: String(MIN_FONT_SIZE),
        max: String(MAX_FONT_SIZE),
        step: "1",
        placeholder: "默认",
        "aria-label": "字号",
        "data-aux-field": "fontSize",
      },
    });
    const sync = (): void => {
      const value = this.styleState.fontSize;
      input.value = value === undefined ? "" : String(value);
    };
    input.addEventListener("change", () => {
      const raw = input.value.trim();
      if (raw === "") {
        delete this.styleState.fontSize;
        sync();
        return;
      }
      const size = normalizeFontSize(Number(raw));
      if (size === undefined) {
        new Notice(`字号需为 ${MIN_FONT_SIZE}–${MAX_FONT_SIZE} 的数字。`);
        sync();
        return;
      }
      this.styleState.fontSize = size;
      sync();
    });
    this.syncers.push(sync);
    sync();
  }

  private addFontWeightRow(parent: HTMLElement): void {
    const row = parent.createDiv({ cls: "newmind-aux-object-row" });
    row.createSpan({ cls: "newmind-aux-object-label", text: "字重" });
    const select = row.createEl("select", {
      cls: "newmind-aux-object-select",
      attr: { "aria-label": "字重", "data-aux-field": "fontWeight" },
    });
    select.createEl("option", { value: "", text: "默认" });
    for (const preset of FONT_WEIGHT_PRESETS) {
      select.createEl("option", { value: String(preset.value), text: preset.label });
    }
    const sync = (): void => {
      const normalized = normalizeFontWeight(this.styleState.fontWeight);
      select.value = normalized === undefined ? "" : String(normalized);
    };
    select.addEventListener("change", () => {
      if (select.value === "") delete this.styleState.fontWeight;
      else this.styleState.fontWeight = Number(select.value);
    });
    this.syncers.push(sync);
    sync();
  }
}
