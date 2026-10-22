function localValue(name: string): string | undefined {
  try {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    return typeof value === "string" && value.trim() ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Dev-only stand-in. Production keeps the real `cloudflare:workers` module. */
export const env = new Proxy({} as Record<string, string | undefined>, {
  get(_target, prop) {
    return typeof prop === "string" ? localValue(prop) : undefined;
  },
  ownKeys() {
    try {
      return typeof process !== "undefined" ? Reflect.ownKeys(process.env) : [];
    } catch {
      return [];
    }
  },
  getOwnPropertyDescriptor(_target, prop) {
    if (typeof prop !== "string") return undefined;
    const value = localValue(prop);
    if (value === undefined) return undefined;
    return { configurable: true, enumerable: true, value };
  },
});
