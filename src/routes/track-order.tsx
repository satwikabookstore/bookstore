import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/site/bits";

export const Route = createFileRoute("/track-order")({
  head: () => ({
    meta: [
      { title: "Track your order — Snacelace" },
      { name: "description", content: "Check the status of your Snacelace order with your order number and email." },
      { property: "og:title", content: "Track your order — Snacelace" },
      { property: "og:description", content: "Check your Snacelace order status." },
    ],
  }),
  component: Track,
});

const steps = ["Order placed", "Packed", "Shipped", "Delivered"];

function Track() {
  const [num, setNum] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<"none" | "found" | "missing">("none");
  return (
    <div className="mx-auto max-w-lg px-4">
      <PageHeader title="Track your order">Enter the order number from your confirmation email.</PageHeader>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const raw = localStorage.getItem(`snacelace-order-${num.trim().toUpperCase()}`);
        setResult(raw && JSON.parse(raw).email.toLowerCase() === email.trim().toLowerCase() ? "found" : "missing");
      }}>
        <input required maxLength={30} value={num} onChange={(e) => setNum(e.target.value)} placeholder="Order number (e.g. SN-123456)" className="h-12 w-full border bg-card px-4 text-sm" />
        <input required type="email" maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="h-12 w-full border bg-card px-4 text-sm" />
        <Button variant="ink" size="lg" className="w-full" type="submit">Track</Button>
      </form>
      {result === "missing" && <p className="mt-6 text-center text-sm text-destructive">We couldn't find an order with those details.</p>}
      {result === "found" && (
        <ol className="mt-10 space-y-4">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3"><span className={i === 0 ? "size-3 rounded-full bg-primary" : "size-3 rounded-full bg-border"} /><span className={i === 0 ? "" : "text-muted-foreground"}>{s}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
}
