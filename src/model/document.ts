export const NEW_MIND_VERSION = 1 as const;

export type NewMindNode = {
  id: string;
  text: string;
  children: NewMindNode[];
  note?: string;
  collapsed?: boolean;
};

export type NewMindDocument = {
  version: typeof NEW_MIND_VERSION;
  root: NewMindNode;
};

export type FormatErrorCode =
  | "INVALID_MARKDOWN"
  | "INVALID_JSON"
  | "INVALID_SCHEMA"
  | "UNSUPPORTED_VERSION";

export class NewMindFormatError extends Error {
  constructor(
    message: string,
    readonly code: FormatErrorCode,
    readonly path?: string,
  ) {
    super(path ? `${message}（${path}）` : message);
    this.name = "NewMindFormatError";
  }
}

export function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

export function createNodeId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `n_${globalThis.crypto.randomUUID()}`;
  }
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function createNode(text = "", id = createNodeId()): NewMindNode {
  return { id, text, children: [] };
}

export function createDocument(rootText = "中心主题", id = createNodeId()): NewMindDocument {
  return { version: NEW_MIND_VERSION, root: createNode(rootText, id) };
}

export function cloneDocument(document: NewMindDocument): NewMindDocument {
  const cloneNode = (node: NewMindNode): NewMindNode => {
    const clone: NewMindNode = {
      id: node.id,
      text: node.text,
      children: node.children.map(cloneNode),
    };
    if (node.note !== undefined) clone.note = node.note;
    if (node.collapsed !== undefined) clone.collapsed = node.collapsed;
    return clone;
  };
  return { version: NEW_MIND_VERSION, root: cloneNode(document.root) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateDocument(value: unknown): NewMindDocument {
  if (!isRecord(value)) {
    throw new NewMindFormatError("图文档必须是一个 JSON 对象", "INVALID_SCHEMA", "$");
  }
  if (!("version" in value) || typeof value.version !== "number" || !Number.isInteger(value.version)) {
    throw new NewMindFormatError("version 必须是整数", "INVALID_SCHEMA", "$.version");
  }
  if (value.version !== NEW_MIND_VERSION) {
    throw new NewMindFormatError(
      `不支持图文档版本 ${String(value.version)}；当前插件只支持版本 ${NEW_MIND_VERSION}`,
      "UNSUPPORTED_VERSION",
      "$.version",
    );
  }

  const allowedDocumentKeys = new Set(["version", "root"]);
  for (const key of Object.keys(value)) {
    if (!allowedDocumentKeys.has(key)) {
      throw new NewMindFormatError(`未知文档字段 ${key}`, "INVALID_SCHEMA", `$.${key}`);
    }
  }

  const ids = new Set<string>();
  const allowedNodeKeys = new Set(["id", "text", "children", "note", "collapsed"]);

  const readNode = (candidate: unknown, path: string): NewMindNode => {
    if (!isRecord(candidate)) {
      throw new NewMindFormatError("节点必须是对象", "INVALID_SCHEMA", path);
    }
    for (const key of Object.keys(candidate)) {
      if (!allowedNodeKeys.has(key)) {
        throw new NewMindFormatError(`未知节点字段 ${key}`, "INVALID_SCHEMA", `${path}.${key}`);
      }
    }
    if (typeof candidate.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(candidate.id)) {
      throw new NewMindFormatError("节点 ID 缺失或格式非法", "INVALID_SCHEMA", `${path}.id`);
    }
    if (ids.has(candidate.id)) {
      throw new NewMindFormatError(`重复节点 ID：${candidate.id}`, "INVALID_SCHEMA", `${path}.id`);
    }
    ids.add(candidate.id);
    if (typeof candidate.text !== "string") {
      throw new NewMindFormatError("节点 text 必须是字符串", "INVALID_SCHEMA", `${path}.text`);
    }
    if (!Array.isArray(candidate.children)) {
      throw new NewMindFormatError("节点 children 必须是数组", "INVALID_SCHEMA", `${path}.children`);
    }
    if (candidate.note !== undefined && typeof candidate.note !== "string") {
      throw new NewMindFormatError("节点 note 必须是字符串", "INVALID_SCHEMA", `${path}.note`);
    }
    if (candidate.collapsed !== undefined && typeof candidate.collapsed !== "boolean") {
      throw new NewMindFormatError("节点 collapsed 必须是布尔值", "INVALID_SCHEMA", `${path}.collapsed`);
    }

    const node: NewMindNode = {
      id: candidate.id,
      text: normalizeNewlines(candidate.text),
      children: candidate.children.map((child, index) => readNode(child, `${path}.children[${index}]`)),
    };
    if (typeof candidate.note === "string" && candidate.note !== "") {
      node.note = normalizeNewlines(candidate.note);
    }
    if (candidate.collapsed === true) node.collapsed = true;
    return node;
  };

  if (!("root" in value)) {
    throw new NewMindFormatError("缺少 root", "INVALID_SCHEMA", "$.root");
  }
  return { version: NEW_MIND_VERSION, root: readNode(value.root, "$.root") };
}
