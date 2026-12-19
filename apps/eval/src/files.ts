import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { Validator } from "@codenhub/validation";

export class EvalError extends Error {}

export function hash(data: unknown): string {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

export function checked<T>(schema: Validator<T>, input: unknown, label: string): T {
  const result = schema(input);
  if (!result.ok) {
    throw new EvalError("Invalid " + label + ". Check fields and limits in the evaluation README.");
  }
  return result.value;
}

export function safe(text: string): string {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (key && text.includes(key)) {
    throw new EvalError("Refused to expose a credential.");
  }
  return text;
}

const MAX_BYTES = 128 * 1024 * 1024;
export async function readJson(file: string): Promise<unknown> {
  const stream = createReadStream(file, { end: MAX_BYTES });
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    if (stream.bytesRead > MAX_BYTES) {
      throw new EvalError("JSON file exceeds 128 MiB.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(safe(Buffer.concat(chunks).toString("utf8")));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new EvalError("Invalid JSON. Check the input file.");
    }
    throw error;
  }
}

export function missing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export async function save(file: string, value: unknown): Promise<void> {
  const text = safe(typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n");
  if (Buffer.byteLength(text) > MAX_BYTES) {
    throw new EvalError("Output exceeds 128 MiB.");
  }
  await mkdir(dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp";
  await writeFile(temp, text, { flag: "wx", mode: 0o600 });
  try {
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}
