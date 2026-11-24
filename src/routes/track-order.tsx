import { createFileRoute } from "@tanstack/react-router";
import { TrackOrderPage } from "@/components/site/TrackOrderPage";

export const Route = createFileRoute("/track-order")({
  head: () => ({
    meta: [
      { title: "Track your order — Satwika Book Store" },
      {
        name: "description",
        content: "Check the status of your Satwika Book Store order with your order number and phone.",
      },
      { property: "og:title", content: "Track your order — Satwika Book Store" },
    ],
  }),
  component: TrackOrderPage,
});
