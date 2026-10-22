import { env as cloudflareEnv } from "cloudflare:workers";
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

function hasWorkerBindings(workers: Record<string, unknown>): boolean {
  if (
    typeof workers["RAZORPAY_KEY_ID"] === "string" ||
    typeof workers["RAZORPAY_KEY_SECRET"] === "string"
  ) {
    return true;
  }
  try {
    return Object.keys(workers).length > 0;
  } catch {
    return false;
  }
}

/** Cloudflare `env` is the source of truth. Context is only used when that binding is empty. */
export function runtimeEnv(fallback?: unknown): Record<string, unknown> {
  try {
    const workers = asRecord(cloudflareEnv);
    if (workers && hasWorkerBindings(workers)) return workers;
  } catch {
    // Local Vite has no Workers binding. The dev stub or the fetch env is the fallback.
  }
  return asRecord(fallback) ?? asRecord(requestEnv.getStore()) ?? {};
}

/** Read one binding from the Cloudflare env, then from the request fallback. */
export function readBinding(fallback: unknown, name: string): string {
  try {
    const value = runtimeEnv(fallback)[name];
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}
