import type { App } from "obsidian";

/**
 * 临时诊断日志：真机上"快捷键没反应""二次打开不渲染"这类问题只能靠现场证据定位。
 * 写入 `<Vault>/.obsidian/plugins/newmind/debug.log`，同时打到开发者工具控制台。
 * v1 收尾前应删掉这个模块与所有调用点。
 */
let host: App | null = null;

const LOG_PATH = ".obsidian/plugins/newmind/debug.log";

export function initDebugLog(app: App): void {
  host = app;
}

export function debugLog(message: string): void {
  const app = host;
  if (!app) return;
  const line = `${new Date().toISOString()} ${message}\n`;
  console.log("[NewMind]", message);
  void app.vault.adapter.append(LOG_PATH, line).catch(() => {});
}
