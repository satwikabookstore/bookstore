import { createFileRoute } from "@tanstack/react-router";
import { publicCatalogResponse } from "@/worker-catalog";

export const Route = createFileRoute("/api/shipping/rates")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const response = await publicCatalogResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not price shipping" }, { status: 502 });
      },
      POST: async ({ request }) => {
        const response = await publicCatalogResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not price shipping" }, { status: 502 });
      },
    },
  },
});
