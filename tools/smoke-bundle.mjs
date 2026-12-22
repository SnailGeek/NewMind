/**
 * Loads the built main.js with a minimal Obsidian stub to catch top-level
 * runtime errors and verify that the plugin registers the expected surface.
 * Obsidian itself is not involved; this only proves the bundle boots.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const requireFromHere = createRequire(import.meta.url);
const bundlePath = path.resolve("main.js");
const source = readFileSync(bundlePath, "utf8");

const registered = { views: [], commands: [], events: [], ribbons: [] };

class Component {
  register() {}
  registerEvent() {}
  registerDomEvent() {}
  registerInterval() {}
  addChild() {}
}

class Events {}

class Plugin extends Component {
  constructor(app, manifest) {
    super();
    this.app = app;
    this.manifest = manifest;
  }
  addRibbonIcon(icon, title) {
    registered.ribbons.push({ icon, title });
    return { addClass() {}, onClick() {} };
  }
  addCommand(command) {
    registered.commands.push(command);
    return command;
  }
  registerView(type, creator) {
    registered.views.push({ type, creator });
  }
  registerEvent(eventRef) {
    registered.events.push(eventRef);
  }
}

class TextFileView extends Component {
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.data = "";
    this.requestSave = () => {};
  }
}

class MarkdownView extends Component {
  constructor(leaf) {
    super();
    this.leaf = leaf;
    this.file = null;
  }
}

class TFile {
  constructor(filePath) {
    this.path = filePath;
    this.extension = filePath.split(".").pop() ?? "";
    this.basename = path.basename(filePath, `.${this.extension}`);
  }
}

class Modal extends Component {
  constructor(app) {
    super();
    this.app = app;
    this.modalEl = { addClass() {} };
    this.contentEl = {};
  }
  setTitle() {}
  open() {}
  close() {}
}

class Setting extends Component {
  setClass() {
    return this;
  }
  addButton() {
    return this;
  }
}

class Notice {
  constructor(message) {
    registered.notice = message;
  }
}

class Menu {
  constructor() {
    this.items = [];
  }
  addItem(callback) {
    const item = {
      setTitle(value) {
        this.title = value;
        return this;
      },
      setIcon(value) {
        this.icon = value;
        return this;
      },
      onClick(handler) {
        this.handler = handler;
        return this;
      },
    };
    callback(item);
    this.items.push(item);
  }
}

const stub = {
  Plugin,
  Component,
  Events,
  TextFileView,
  MarkdownView,
  TFile,
  Notice,
  Modal,
  Setting,
  Menu,
  setIcon() {},
  normalizePath: (value) => value,
  debounce: (fn) => fn,
};

const stubRequire = (specifier) => {
  if (specifier === "obsidian") return stub;
  return requireFromHere(specifier);
};

const moduleObject = { exports: {} };
const factory = new Function("require", "module", "exports", source);
factory(stubRequire, moduleObject, moduleObject.exports);

const PluginClass = moduleObject.exports.default ?? moduleObject.exports;
if (typeof PluginClass !== "function") {
  throw new Error("main.js 没有导出插件类");
}

const app = {
  workspace: {
    on: () => new Events(),
    onLayoutReady: (callback) => callback(),
    getActiveFile: () => null,
    getMostRecentLeaf: () => null,
    getActiveViewOfType: () => null,
    getLeaf: () => ({ setViewState: async () => {} }),
    detachLeavesOfType: () => {},
  },
  metadataCache: { getFileCache: () => null },
  vault: {
    getAbstractFileByPath: () => null,
    create: async () => new TFile("未命名逻辑图.md"),
    cachedRead: async () => "",
    read: async () => "",
    adapter: { exists: async () => true, append: async () => {} },
  },
};

const plugin = new PluginClass(app, { id: "newmind" });
// Obsidian 插件入口在 onload 中监听文件列表点击；冒烟脚本不加载视图，只需要最小 document。
globalThis.document ??= {
  addEventListener() {},
  removeEventListener() {},
  querySelector() {
    return null;
  },
};
await plugin.onload();
plugin.onunload();

const failures = [];
if (!registered.views.some((entry) => entry.type === "newmind-chart")) {
  failures.push("未注册 newmind-chart 视图");
}
if (registered.commands.length < 6) {
  failures.push(`命令数量不足：${registered.commands.length}`);
}
if (registered.ribbons.length === 0) {
  failures.push("未注册 ribbon 图标");
}
if (registered.events.length === 0) {
  failures.push("未注册 workspace 事件");
}
if (typeof registered.views[0]?.creator !== "function") {
  failures.push("视图工厂不是函数");
}

if (failures.length > 0) {
  console.error("冒烟测试失败：\n- " + failures.join("\n- "));
  process.exit(1);
}

console.log(
  `冒烟测试通过：视图 ${registered.views.length} 个，命令 ${registered.commands.length} 个，ribbon ${registered.ribbons.length} 个，事件 ${registered.events.length} 个`,
);
