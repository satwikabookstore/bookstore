import { AsyncLocalStorage } from "node:async_hooks";

const requestEnv = new AsyncLocalStorage<unknown>();

function recordsFrom(value: unknown): Record<string, unknown>[] {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const sources = [record];
  const cloudflare = record["cloudflare"];
  if (cloudflare && typeof cloudflare === "object") {
    const nested = cloudflare as Record<string, unknown>;
    sources.push(nested);
    if (nested["env"] && typeof nested["env"] === "object") {
      sources.push(nested["env"] as Record<string, unknown>);
    }
  }
  if (record["env"] && typeof record["env"] === "object") {
    sources.push(record["env"] as Record<string, unknown>);
  }
  return sources;
}

function readString(source: Record<string, unknown>, name: string): string {
  try {
    const value = source[name];
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

/** Keep the Worker `env` argument available for the rest of this request. */
export function runWithRequestEnv<T>(env: unknown, fn: () => T): T {
  return requestEnv.run(env, fn);
}

function withRazorpayKeys(value: unknown): Record<string, unknown> | null {
  for (const source of recordsFrom(value)) {
    if (readString(source, "RAZORPAY_KEY_ID") || readString(source, "RAZORPAY_KEY_SECRET")) return source;
  }
  return null;
}

/**
 * Synchronous env for this request. Route context wins, then the `env`
 * argument Cloudflare passed to the worker `fetch`.
 */
export function runtimeEnv(fallback?: unknown): Record<string, unknown> {
  return (
    withRazorpayKeys(fallback) ??
    withRazorpayKeys(requestEnv.getStore()) ??
    recordsFrom(fallback)[0] ??
    recordsFrom(requestEnv.getStore())[0] ??
    {}
  );
}

/** Read one binding from the handler context or the worker `env` argument. */
export function readBinding(fallback: unknown, name: string): string {
  for (const source of recordsFrom(fallback)) {
    const value = readString(source, name);
    if (value) return value;
  }
  for (const source of recordsFrom(requestEnv.getStore())) {
    const value = readString(source, name);
    if (value) return value;
  }
  return "";
}
