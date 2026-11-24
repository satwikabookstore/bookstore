import { createFileRoute, redirect } from "@tanstack/react-router";

/** Legacy jewelry campaign URL retained as a safe redirect after the bookstore conversion. */
export const Route = createFileRoute("/snakelace")({
  beforeLoad: () => {
    throw redirect({ to: "/shop" });
  },
});
