import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

function firstSet(...values: Array<string | undefined>) {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/** Public key id only. Payment secrets stay in the server environment. */
function razorpayBuildPlugin(keyId: string): Plugin {
  return {
    name: "razorpay-build-env",
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").includes("/src/worker-payments.ts")) return null;
      return code.replaceAll('"__BAKED_RAZORPAY_KEY_ID__"', JSON.stringify(keyId));
    },
  };
}

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), "");
  const razorpayKeyId = firstSet(
    process.env.RAZORPAY_KEY_ID,
    process.env.VITE_RAZORPAY_KEY_ID,
    fileEnv.RAZORPAY_KEY_ID,
    fileEnv.VITE_RAZORPAY_KEY_ID,
  );
  return {
    define: {
      "import.meta.env.VITE_RAZORPAY_KEY_ID": JSON.stringify(razorpayKeyId),
    },
    plugins: [
      razorpayBuildPlugin(razorpayKeyId),
      tanstackStart({
        server: { entry: "server" },
      }),
      nitro({ preset: "vercel" }),
      viteReact(),
      tailwindcss(),
      tsConfigPaths(),
    ],
    server: {
      port: 5173,
      strictPort: false,
      proxy: {
        "/api": {
          target: "http://localhost:5000",
          changeOrigin: true,
        },
      },
    },
  };
});
