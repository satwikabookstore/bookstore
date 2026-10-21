import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchAdminStats } from "@/lib/admin-api";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [{ title: "Admin dashboard — Snacelace" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  const [stats, setStats] = useState({
    totalOrders: 0,
    paidOrders: 0,
    pendingOrders: 0,
    totalRevenuePaise: 0,
    codToCollectPaise: 0,
    codToCollectCount: 0,
    codRemittancePendingPaise: 0,
    codRemittancePendingCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminStats()
      .then((d) =>
        setStats({
          totalOrders: d.totalOrders ?? 0,
          paidOrders: d.paidOrders ?? 0,
          pendingOrders: d.pendingOrders ?? 0,
          totalRevenuePaise: d.totalRevenuePaise ?? 0,
          codToCollectPaise: d.codToCollectPaise ?? 0,
          codToCollectCount: d.codToCollectCount ?? 0,
          codRemittancePendingPaise: d.codRemittancePendingPaise ?? 0,
          codRemittancePendingCount: d.codRemittancePendingCount ?? 0,
        }),
      )
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: "Total orders", value: stats.totalOrders },
    { label: "Paid orders", value: stats.paidOrders },
    { label: "Pending orders", value: stats.pendingOrders },
    {
      label: "Total revenue",
      value: `₹${(stats.totalRevenuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`,
    },
    {
      label: "COD to collect",
      value: `₹${(stats.codToCollectPaise / 100).toLocaleString("en-IN")} (${stats.codToCollectCount})`,
    },
    {
      label: "COD remittance pending",
      value: `₹${(stats.codRemittancePendingPaise / 100).toLocaleString("en-IN")} (${stats.codRemittancePendingCount})`,
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-3xl md:text-4xl">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Store overview</p>
      </div>

      {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="border bg-card p-5">
            <p className="text-xs tracking-wider text-muted-foreground uppercase">{c.label}</p>
            <p className="mt-3 font-serif text-3xl">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <Link to="/admin/products" className="border bg-card px-4 py-2 text-sm underline-offset-4 hover:underline">
          Manage products
        </Link>
        <Link to="/admin/orders" className="border bg-card px-4 py-2 text-sm underline-offset-4 hover:underline">
          View orders
        </Link>
      </div>
    </div>
  );
}
