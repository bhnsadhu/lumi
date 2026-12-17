import { Problem } from "./domain.ts";

// Enforce the limit on bytes read, including when the stream has no declared length.
export async function readJson(source: Request | Response, limit: number) {
  const reader = source.body?.getReader();
  if (!reader) throw new Problem(400, "invalid");
  const chunks = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Problem(413, "too_large");
    }
    chunks.push(chunk.value);
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    return { raw: JSON.parse(text), size };
  } catch {
    throw new Problem(400, "invalid");
  }
}
