const KNOWN_BINDINGS = [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "VITE_RAZORPAY_KEY_ID",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];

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

function runningOnWorkers(): boolean {
  try {
    return typeof navigator !== "undefined" && String(navigator.userAgent).includes("Cloudflare-Workers");
  } catch {
    return false;
  }
}

async function loadWorkersEnv(): Promise<unknown> {
  if (!runningOnWorkers()) return null;
  try {
    const mod = await import("./cloudflare-bindings");
    return mod.workersBindings();
  } catch {
    return null;
  }
}

/** Read one binding from the handler context or an already merged env object. */
export function readBinding(fallback: unknown, name: string): string {
  for (const source of recordsFrom(fallback)) {
    const value = readString(source, name);
    if (value) return value;
  }
  return "";
}

function copyBindings(source: unknown, into: Record<string, string>) {
  for (const record of recordsFrom(source)) {
    let names: string[] = [];
    try {
      names = Object.keys(record);
    } catch {
      names = [];
    }
    for (const name of new Set([...names, ...KNOWN_BINDINGS])) {
      const value = readString(record, name);
      if (value) into[name] = value;
    }
  }
}

/**
 * Bindings for one request. The Workers `env` import wins over context,
 * because dashboard variables are not on `process.env`.
 */
export async function runtimeEnv(fallback: unknown): Promise<Record<string, string>> {
  const merged: Record<string, string> = {};
  copyBindings(fallback, merged);
  const workers = await loadWorkersEnv();
  if (workers) copyBindings(workers, merged);
  return merged;
}
