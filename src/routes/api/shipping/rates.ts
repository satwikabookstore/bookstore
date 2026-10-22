import { createFileRoute } from "@tanstack/react-router";
import { publicCatalogResponse, worldwideShippingQuote } from "@/worker-catalog";
import { runtimeEnv } from "@/worker-env";

function fallbackRates() {
  return Response.json(worldwideShippingQuote(null));
}

async function shippingRates(request: Request) {
  try {
    const response = await publicCatalogResponse(request, runtimeEnv());
    if (response) return response;
    console.error("[shipping/rates] shipping handler returned no response");
    return fallbackRates();
  } catch (error) {
    console.error("[shipping/rates]", error);
    return fallbackRates();
  }
}

export const Route = createFileRoute("/api/shipping/rates")({
  server: {
    handlers: {
      GET: async ({ request }) => shippingRates(request),
      POST: async ({ request }) => shippingRates(request),
    },
  },
});
