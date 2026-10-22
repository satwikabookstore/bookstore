import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { publicAdminResponse } from "./worker-admin";
import { publicCatalogResponse } from "./worker-catalog";
import { runWithRequestEnv } from "./worker-env";
import { publicPaymentResponse } from "./worker-payments";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function workerEnv(second: unknown): unknown {
  if (!second || typeof second !== "object") return second;
  const record = second as Record<string, unknown>;
  if (typeof record["RAZORPAY_KEY_ID"] === "string" || typeof record["RAZORPAY_KEY_SECRET"] === "string") {
    return second;
  }
  if (record["env"] && typeof record["env"] === "object") return record["env"];
  const cloudflare = record["cloudflare"];
  if (cloudflare && typeof cloudflare === "object") {
    const nested = cloudflare as Record<string, unknown>;
    if (nested["env"] && typeof nested["env"] === "object") return nested["env"];
    return cloudflare;
  }
  const context = record["context"];
  if (context && typeof context === "object") {
    const ctx = context as Record<string, unknown>;
    if (ctx["env"] && typeof ctx["env"] === "object") return ctx["env"];
  }
  return second;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const bound = workerEnv(env) ?? workerEnv(ctx);
    return runWithRequestEnv(bound, async () => {
      try {
        const admin = await publicAdminResponse(request, bound);
        if (admin) return admin;
        const payment = await publicPaymentResponse(request, bound);
        if (payment) return payment;
        const catalog = await publicCatalogResponse(request, bound);
        if (catalog) return catalog;
        const handler = await getServerEntry();
        const response = await handler.fetch(request, { context: { env: bound } });
        return await normalizeCatastrophicSsrResponse(response);
      } catch (error) {
        console.error(error);
        return new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
    });
  },
};
