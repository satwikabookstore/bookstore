import { env } from "cloudflare:workers";

/** Live Worker bindings. Loaded only from a Workers request, never at local SSR startup. */
export function workersBindings(): Record<string, unknown> {
  return env as unknown as Record<string, unknown>;
}
