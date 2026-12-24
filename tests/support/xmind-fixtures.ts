import { strToU8, zipSync } from "fflate";

/** 构造测试用的 .xmind 归档：只需要 content.json 与最小 manifest，不经过生产导出逻辑。 */
export function xmindArchive(sheets: unknown[]): Uint8Array {
  return zipSync(
    {
      "content.json": strToU8(JSON.stringify(sheets)),
      "manifest.json": strToU8(JSON.stringify({ "file-entries": { "content.json": {} } })),
    },
    { level: 0 },
  );
}
