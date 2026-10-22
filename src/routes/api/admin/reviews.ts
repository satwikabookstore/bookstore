import { createFileRoute } from "@tanstack/react-router";
import { publicAdminResponse } from "@/worker-admin";

export const Route = createFileRoute("/api/admin/reviews")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const response = await publicAdminResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not load reviews" }, { status: 502 });
      },
    },
  },
});
