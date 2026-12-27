import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import type { LanguageModelV1 } from "ai";
import { getEnv } from "@/lib/env";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GOOGLE_MODEL = "gemini-3.5-flash-lite";

// Preserves Gemini 3.x thoughtSignature across multi-step tool calls in AI SDK v4
const thoughtSignatureStore = new Map<string, string>();
const thoughtSignatureByName = new Map<string, string>();
const MAX_SIGNATURE_CACHE = 1000;

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`)
    .join(",")}}`;
}

function signatureKey(functionCall: unknown): string {
  if (!functionCall || typeof functionCall !== "object") {
    return String(functionCall);
  }
  const fc = functionCall as { name?: unknown; args?: unknown };
  return stableJson({ name: fc.name ?? "", args: fc.args ?? {} });
}

function recordThoughtSignatures(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) recordThoughtSignatures(item);
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.functionCall && typeof record.thoughtSignature === "string") {
    if (thoughtSignatureStore.size >= MAX_SIGNATURE_CACHE) {
      const oldest = thoughtSignatureStore.keys().next().value;
      if (oldest) thoughtSignatureStore.delete(oldest);
    }
    thoughtSignatureStore.set(
      signatureKey(record.functionCall),
      record.thoughtSignature
    );
    const fc = record.functionCall as { name?: unknown };
    if (typeof fc.name === "string") {
      thoughtSignatureByName.set(fc.name, record.thoughtSignature);
    }
  }

  for (const val of Object.values(record)) {
    recordThoughtSignatures(val);
  }
}

function injectThoughtSignatures(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) injectThoughtSignatures(item);
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.functionCall && typeof record.thoughtSignature !== "string") {
    const fc = record.functionCall as { name?: unknown };
    const sig =
      thoughtSignatureStore.get(signatureKey(record.functionCall)) ??
      (typeof fc.name === "string"
        ? thoughtSignatureByName.get(fc.name)
        : undefined);
    if (sig) {
      record.thoughtSignature = sig;
    }
  }

  for (const val of Object.values(record)) {
    injectThoughtSignatures(val);
  }
}

const geminiThoughtFetch: typeof fetch = async (input, init) => {
  let nextInit = init;
  if (init?.body && typeof init.body === "string") {
    try {
      const parsed = JSON.parse(init.body) as Record<string, unknown>;
      injectThoughtSignatures(parsed);
      const urlStr = typeof input === "string" ? input : input.toString();
      if (urlStr.includes("gemini-3")) {
        const genCfg =
          (parsed.generationConfig as Record<string, unknown> | undefined) ?? {};
        if (!genCfg.thinkingConfig) {
          parsed.generationConfig = {
            ...genCfg,
            thinkingConfig: { thinkingLevel: "minimal" },
          };
        }
      }
      nextInit = { ...init, body: JSON.stringify(parsed) };
    } catch {
      // leave body unchanged if non-JSON
    }
  }

  const response = await fetch(input, nextInit);
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      const json = (await response.clone().json()) as unknown;
      recordThoughtSignatures(json);
    } catch {
      // ignore non-parseable JSON
    }
    return response;
  }

  if (contentType.includes("text/event-stream") && response.body) {
    const decoder = new TextDecoder();
    let buffer = "";
    const tapStream = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const cleaned = line.replace(/^data:\s*/, "").trim();
          if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
            try {
              recordThoughtSignatures(JSON.parse(cleaned));
            } catch {
              // partial or non-JSON line
            }
          }
        }
      },
    });

    return new Response(response.body.pipeThrough(tapStream), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  return response;
};

export function getGenieModelSpec(): {
  provider: "groq" | "google";
  modelId: string;
} {
  const env = getEnv();
  const explicitModel = process.env.LLM_MODEL?.trim();

  if (env.LLM_PROVIDER === "google" && env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return {
      provider: "google",
      modelId: explicitModel || DEFAULT_GOOGLE_MODEL,
    };
  }

  if (env.GROQ_API_KEY) {
    return {
      provider: "groq",
      modelId: explicitModel || DEFAULT_GROQ_MODEL,
    };
  }

  if (env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return {
      provider: "google",
      modelId: explicitModel || DEFAULT_GOOGLE_MODEL,
    };
  }

  throw new Error(
    "No LLM API key configured. Set GROQ_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY in .env.local"
  );
}

export function getGenieLanguageModel(overrideModelId?: string): LanguageModelV1 {
  const spec = getGenieModelSpec();
  const modelId = overrideModelId || spec.modelId;

  if (spec.provider === "google") {
    const googleProvider = createGoogleGenerativeAI({
      apiKey: getEnv().GOOGLE_GENERATIVE_AI_API_KEY,
      fetch: geminiThoughtFetch,
    });
    return googleProvider(modelId);
  }

  return groq(modelId);
}
