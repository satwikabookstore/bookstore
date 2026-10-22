function readProcessEnv(name: string): string {
  try {
    const value = typeof process !== "undefined" ? process.env[name] : undefined;
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

/** Server environment. On Vercel these are the project environment variables. */
export function runtimeEnv(): Record<string, string> {
  const names = [
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "VITE_RAZORPAY_KEY_ID",
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_ANON_KEY",
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DELHIVERY_API_TOKEN",
    "DELHIVERY_PICKUP_PINCODE",
    "DELHIVERY_ENV",
  ];
  const env: Record<string, string> = {};
  for (const name of names) {
    const value = readProcessEnv(name);
    if (value) env[name] = value;
  }
  return env;
}

export function readBinding(_fallback: unknown, name: string): string {
  return readProcessEnv(name);
}
