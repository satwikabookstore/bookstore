import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

/** Local Vite rewrites this import. The production build keeps `cloudflare:workers`. */
function cloudflareWorkersDevStub(): Plugin {
  return {
    name: "cloudflare-workers-dev-stub",
    apply: "serve",
    enforce: "pre",
    transform(code, id) {
      const file = id.replace(/\\/g, "/");
      if (!file.includes("/src/worker-env.ts")) return null;
      if (!code.includes('from "cloudflare:workers"')) return null;
      return code.replaceAll('from "cloudflare:workers"', 'from "./cloudflare-workers-dev"');
    },
  };
}

function cloudflareBuildPlugin(): Plugin[] {
  const plugin = cloudflare({ viteEnvironment: { name: "ssr" } });
  const list = Array.isArray(plugin) ? plugin : [plugin];
  return list.map((entry) => ({ ...entry, apply: "build" }));
}

function firstSet(...values: Array<string | undefined>) {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

/** Public key id only. Payment secrets stay in the Cloudflare runtime env. */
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
    cloudflareWorkersDevStub(),
    razorpayBuildPlugin(razorpayKeyId),
    ...cloudflareBuildPlugin(),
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

