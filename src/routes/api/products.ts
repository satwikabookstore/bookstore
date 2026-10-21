import { createFileRoute } from "@tanstack/react-router";
import { publicCatalogResponse } from "@/worker-catalog";

export const Route = createFileRoute("/api/products")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const response = await publicCatalogResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not load catalog" }, { status: 502 });
      },
    },
  },
});
