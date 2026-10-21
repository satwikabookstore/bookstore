import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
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

/** Public key can ship to the browser. The secret is replaced only in the server build. */
function razorpayBuildPlugin(keyId: string, keySecret: string): Plugin {
  return {
    name: "razorpay-build-env",
    enforce: "pre",
    transform(code, id) {
      if (!id.replace(/\\/g, "/").includes("/src/worker-payments.ts")) return null;
      const name = this.environment?.name;
      const serverBuild = name === "ssr" || name === "server";
      return code
        .replaceAll('"__BAKED_RAZORPAY_KEY_ID__"', JSON.stringify(serverBuild ? keyId : ""))
        .replaceAll('"__BAKED_RAZORPAY_KEY_SECRET__"', JSON.stringify(serverBuild ? keySecret : ""));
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
  const razorpayKeySecret = firstSet(process.env.RAZORPAY_KEY_SECRET, fileEnv.RAZORPAY_KEY_SECRET);
  return {
  define: {
    "import.meta.env.VITE_RAZORPAY_KEY_ID": JSON.stringify(razorpayKeyId),
  },
  plugins: [
    razorpayBuildPlugin(razorpayKeyId, razorpayKeySecret),
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tanstackStart({
      server: { entry: "server" },
    }),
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

