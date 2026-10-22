import { AsyncLocalStorage } from "node:async_hooks";

const requestEnv = new AsyncLocalStorage<unknown>();

/** Keep the Worker fetch `env` available for the rest of this request. */
export function runWithRequestEnv<T>(env: unknown, fn: () => T): T {
  return requestEnv.run(env, fn);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  return value as Record<string, unknown>;
}

function readString(source: Record<string, unknown>, name: string): string {
  try {
    const value = source[name];
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

/** context, context.env, and context.cloudflare.env, in that order. */
function sourcesFrom(value: unknown): Record<string, unknown>[] {
  const record = asRecord(value);
  if (!record) return [];
  const sources = [record];
  const nestedEnv = asRecord(record["env"]);
  if (nestedEnv) sources.push(nestedEnv);
  const cloudflare = asRecord(record["cloudflare"]);
  if (cloudflare) {
    sources.push(cloudflare);
    const cloudflareEnv = asRecord(cloudflare["env"]);
    if (cloudflareEnv) sources.push(cloudflareEnv);
  }
  const context = asRecord(record["context"]);
  if (context && context !== record) sources.push(...sourcesFrom(context));
  return sources;
}

function withRazorpayKeys(value: unknown): Record<string, unknown> | null {
  for (const source of sourcesFrom(value)) {
    if (readString(source, "RAZORPAY_KEY_ID") || readString(source, "RAZORPAY_KEY_SECRET")) return source;
  }
  return null;
}

/** Bindings from the TanStack request context, then from the Worker fetch `env`. */
export function runtimeEnv(fallback?: unknown): Record<string, unknown> {
  return (
    withRazorpayKeys(fallback) ??
    withRazorpayKeys(requestEnv.getStore()) ??
    sourcesFrom(fallback)[0] ??
    sourcesFrom(requestEnv.getStore())[0] ??
    {}
  );
}

/** Read one binding from context, context.env, or context.cloudflare.env. */
export function readBinding(fallback: unknown, name: string): string {
  for (const source of sourcesFrom(runtimeEnv(fallback))) {
    const value = readString(source, name);
    if (value) return value;
  }
  return "";
}
