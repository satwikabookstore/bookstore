import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpen, IndianRupee, PackageCheck, ShoppingBag, Tags } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAdminCategories, fetchAdminProducts, fetchAdminStats } from "@/lib/admin-api";
import { bookstoreCategories, bookstoreProducts } from "@/lib/public-catalog";
import { mapApiProduct, type BookCategory } from "@/lib/products";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "Dashboard — Satwika Book Store Admin" }, { name: "robots", content: "noindex" }] }),
  component: AdminDashboard,
});

function AdminDashboard() {
  const [stats, setStats] = useState({
    todayOrders: 0,
    todayRevenuePaise: 0,
    totalOrders: 0,
    paidOrders: 0,
    pendingOrders: 0,
    totalRevenuePaise: 0,
    totalBooks: 0,
    lowStockBooks: 0,
    categories: 0,
    ordersToPack: 0,
    awaitingPickup: 0,
    inTransit: 0,
    deliveredOrders: 0,
    cancelledOrders: 0,
    exceptionOrders: 0,
    prepaidOrders: 0,
    codOrders: 0,
    averageOrderValuePaise: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchAdminStats(), fetchAdminProducts(), fetchAdminCategories()])
      .then(([rawOrderStats, rawProductData, rawCategoryData]) => {
        const orderStats = rawOrderStats as Record<string, number>;
        const productData = rawProductData as { products?: Record<string, unknown>[] };
        const categoryData = rawCategoryData as { categories?: BookCategory[] };
        const books = bookstoreProducts(
          (productData.products || []).map((book) => mapApiProduct(book)),
          false,
        );
        const categories = bookstoreCategories(categoryData.categories || [], false);
        setStats({
          todayOrders: orderStats.todayOrders ?? 0,
          todayRevenuePaise: orderStats.todayRevenuePaise ?? 0,
          totalOrders: orderStats.totalOrders ?? 0,
          paidOrders: orderStats.paidOrders ?? 0,
          pendingOrders: orderStats.pendingOrders ?? 0,
          totalRevenuePaise: orderStats.totalRevenuePaise ?? 0,
          totalBooks: books.length,
          lowStockBooks: books.filter((book: { active?: boolean; stock?: number }) => book.active !== false && Number(book.stock || 0) <= 5).length,
          categories: categories.length,
          ordersToPack: orderStats.ordersToPack ?? 0,
          awaitingPickup: orderStats.awaitingPickup ?? 0,
          inTransit: orderStats.inTransit ?? 0,
          deliveredOrders: orderStats.deliveredOrders ?? 0,
          cancelledOrders: orderStats.cancelledOrders ?? 0,
          exceptionOrders: orderStats.exceptionOrders ?? 0,
          prepaidOrders: orderStats.prepaidOrders ?? 0,
          codOrders: orderStats.codOrders ?? 0,
          averageOrderValuePaise: orderStats.averageOrderValuePaise ?? 0,
        });
      })
      .catch((nextError) => setError(nextError.message))
      .finally(() => setLoading(false));
  }, []);

  const cards = [
    { label: "Today's revenue", value: `₹${(stats.todayRevenuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`, note: `${stats.todayOrders} orders today`, icon: IndianRupee, tone: "bg-emerald-100 text-emerald-700" },
    { label: "Orders to pack", value: stats.ordersToPack, note: "Accepted and awaiting packing", icon: PackageCheck, tone: "bg-amber-100 text-amber-800" },
    { label: "Awaiting pickup", value: stats.awaitingPickup, note: "Packed or pickup pending", icon: ShoppingBag, tone: "bg-sky-100 text-sky-700" },
    { label: "In transit", value: stats.inTransit, note: "Courier movement", icon: ShoppingBag, tone: "bg-violet-100 text-violet-700" },
    { label: "Delivered", value: stats.deliveredOrders, note: "Completed deliveries", icon: PackageCheck, tone: "bg-emerald-100 text-emerald-700" },
    { label: "Cancelled / RTO", value: stats.exceptionOrders, note: `${stats.cancelledOrders} cancelled`, icon: Tags, tone: "bg-red-100 text-red-700" },
    { label: "Catalog books", value: stats.totalBooks, note: `${stats.lowStockBooks} low stock`, icon: BookOpen, tone: "bg-indigo-100 text-indigo-700" },
    { label: "Categories", value: stats.categories, note: "Customer filters", icon: Tags, tone: "bg-violet-100 text-violet-700" },
    { label: "Total orders", value: stats.totalOrders, note: `${stats.pendingOrders} awaiting action`, icon: ShoppingBag, tone: "bg-amber-100 text-amber-800" },
    { label: "Paid orders", value: stats.paidOrders, note: "Ready to fulfil", icon: PackageCheck, tone: "bg-emerald-100 text-emerald-700" },
    { label: "Revenue", value: `₹${(stats.totalRevenuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`, note: "Verified online payments", icon: IndianRupee, tone: "bg-sky-100 text-sky-700" },
    { label: "Average order value", value: `₹${(stats.averageOrderValuePaise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`, note: `${stats.prepaidOrders} prepaid · ${stats.codOrders} COD`, icon: IndianRupee, tone: "bg-slate-100 text-slate-700" },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm font-bold text-primary">Store overview</p><h1 className="mt-1 text-3xl font-black md:text-4xl">Dashboard</h1><p className="mt-2 text-sm text-muted-foreground">Manage the catalog and follow every customer order.</p></div>
        <Link to="/" className="rounded-xl border bg-white px-4 py-2.5 text-sm font-bold shadow-sm hover:border-primary hover:text-primary">Open storefront</Link>
      </div>

      {loading && <p className="rounded-xl border bg-white p-5 text-sm text-muted-foreground">Loading store data…</p>}
      {error && <p className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4"><div><p className="text-sm font-bold text-muted-foreground">{card.label}</p><p className="mt-2 text-3xl font-black text-slate-950">{card.value}</p></div><span className={`flex size-11 items-center justify-center rounded-xl ${card.tone}`}><card.icon className="size-5" /></span></div>
            <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">{card.note}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-white p-6 shadow-sm">
          <p className="text-sm font-bold text-primary">Action center</p>
          <h2 className="mt-2 text-2xl font-black">What needs attention?</h2>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <ActionLink to="/admin/orders" label="Pending orders" value={stats.pendingOrders} />
            <ActionLink to="/admin/orders" label="Orders to pack" value={stats.ordersToPack} />
            <ActionLink to="/admin/orders" label="Awaiting pickup" value={stats.awaitingPickup} />
            <ActionLink to="/admin/products" label="Low-stock books" value={stats.lowStockBooks} />
          </div>
        </div>
        <div className="rounded-2xl bg-[#2b1207] p-6 text-white"><p className="text-sm font-bold text-amber-300">Catalog setup</p><h2 className="mt-2 text-2xl font-black">Build your book collection</h2><p className="mt-2 max-w-lg text-sm leading-6 text-white/65">Create categories first, then assign every book to the right shelf so customers can browse by category or choose All.</p><div className="mt-5 flex flex-wrap gap-2"><Link to="/admin/categories" className="rounded-lg bg-white px-4 py-2.5 text-sm font-extrabold text-primary">Manage categories</Link><Link to="/admin/products" className="rounded-lg border border-white/20 px-4 py-2.5 text-sm font-extrabold text-white">Add a book</Link></div></div>
        <div className="rounded-2xl border bg-white p-6 shadow-sm"><p className="text-sm font-bold text-primary">Manual order workflow</p><h2 className="mt-2 text-2xl font-black">Fulfil customer orders</h2><p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">Review payment status, arrange delivery manually, then add the courier and tracking details for the customer.</p><Link to="/admin/orders" className="mt-5 inline-flex rounded-lg bg-primary px-4 py-2.5 text-sm font-extrabold text-white">View orders</Link></div>
      </div>
    </div>
  );
}

function ActionLink({ to, label, value }: { to: "/admin/orders" | "/admin/products"; label: string; value: number }) {
  return <Link to={to} className="flex items-center justify-between rounded-xl border bg-slate-50 px-3 py-3 text-sm hover:border-primary"><span>{label}</span><span className="font-black text-primary">{value}</span></Link>;
}
