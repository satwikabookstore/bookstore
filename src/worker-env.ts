/** Cloudflare bindings for file routes. `process.env` is empty in the worker and can throw. */
export async function runtimeEnv(fallback: unknown): Promise<unknown> {
  if (fallback && typeof fallback === "object") return fallback;
  try {
    const mod = await import(/* @vite-ignore */ "cloudflare:workers");
    if (mod && typeof mod === "object" && "env" in mod) return mod.env;
  } catch {
    // Local dev has no Workers binding. Public Vite variables are the fallback.
  }
  return fallback;
}
