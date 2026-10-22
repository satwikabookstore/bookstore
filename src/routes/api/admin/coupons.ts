import { createFileRoute } from "@tanstack/react-router";
import { publicAdminResponse } from "@/worker-admin";

export const Route = createFileRoute("/api/admin/coupons")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const response = await publicAdminResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not load coupons" }, { status: 502 });
      },
      POST: async ({ request }) => {
        const response = await publicAdminResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not create coupon" }, { status: 502 });
      },
    },
  },
});
