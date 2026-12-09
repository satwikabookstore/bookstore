import { Link, useRouterState } from "@tanstack/react-router";
import { Activity, BarChart3, Bell, Clock3, Eye, IndianRupee, LayoutDashboard, LibraryBig, LogOut, Menu, MessageSquareHeart, RotateCcw, Search, Settings, ShoppingBag, Tags, Target, Ticket, Truck, Users, Warehouse, X } from "lucide-react";
import { useEffect, useState } from "react";
import { fetchAdminNotifications, fetchAdminSearch, markAdminNotificationRead, markAllAdminNotificationsRead } from "@/lib/admin-api";
import { adminSignOut } from "@/lib/supabase-client";
import { cn } from "@/lib/utils";

const navGroups = [
  { label: "Overview", items: [{ to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true }] },
  { label: "Orders", items: [
    { to: "/admin/orders", label: "All orders", icon: ShoppingBag },
    { to: "/admin/orders", label: "Prospect orders", icon: Clock3, search: { view: "prospects" as const } },
  ] },
  { label: "Catalogue", items: [
    { to: "/admin/products", label: "All books", icon: LibraryBig },
    { to: "/admin/categories", label: "Categories", icon: Tags },
  ] },
  { label: "Inventory", items: [{ to: "/admin/inventory", label: "Stock & ledger", icon: Warehouse }] },
  { label: "Shipping", items: [{ to: "/admin/shipping", label: "Shipping workspace", icon: Truck }] },
  { label: "Finance", items: [{ to: "/admin/finance", label: "Finance & settlements", icon: IndianRupee }] },
  { label: "Reports & analytics", items: [{ to: "/admin/reports", label: "Business reports", icon: BarChart3 }] },
  { label: "Returns & exceptions", items: [{ to: "/admin/returns", label: "Returns, NDR & RTO", icon: RotateCcw }] },
  { label: "Marketing", items: [{ to: "/admin/marketing", label: "Marketing overview", icon: Target }, { to: "/admin/coupons", label: "Coupons", icon: Ticket }] },
  { label: "Customers", items: [{ to: "/admin/customers", label: "Customer directory", icon: Users }, { to: "/admin/reviews", label: "Reviews & ratings", icon: MessageSquareHeart }] },
  { label: "Settings", items: [{ to: "/admin/settings", label: "Store settings", icon: Settings }] },
  { label: "Operations", items: [{ to: "/admin/integrations", label: "Integration status", icon: Activity }, { to: "/admin/activity", label: "Activity logs", icon: Clock3 }] },
] as const;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.search });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<Array<{ id: string; label: string; meta: string; link: string }>>([]);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; description?: string; link?: string; read_at?: string | null }>>([]);
  const [noticeOpen, setNoticeOpen] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => { if (searchTerm.trim().length < 2) return setSearchResults([]); void fetchAdminSearch(searchTerm).then((data) => setSearchResults((data.results || []) as typeof searchResults)).catch(() => setSearchResults([])); }, 300); return () => window.clearTimeout(timer); }, [searchTerm]);
  useEffect(() => { void fetchAdminNotifications({ limit: "20" }).then((data) => setNotifications((data.notifications || []) as typeof notifications)).catch(() => undefined); }, []);

  const navigation = (mobile = false) => (
    <nav className={cn("flex flex-col gap-1", mobile ? "p-3" : "min-h-0 flex-1 overflow-y-auto px-3 py-5")} aria-label="Admin navigation">
      {navGroups.map((group) => <div key={group.label} className="space-y-1">
        <p className={cn("px-3 pt-3 text-[0.65rem] font-bold uppercase tracking-[0.16em]", mobile ? "text-muted-foreground" : "text-white/35")}>{group.label}</p>
        {group.items.map((item) => {
        const active = "search" in item
          ? pathname === item.to && search.view === "prospects"
          : "exact" in item && item.exact ? pathname === item.to : pathname.startsWith(item.to) && search.view !== "prospects";
        return (
          <Link
            key={`${item.to}-${item.label}`}
            to={item.to}
            search={"search" in item ? item.search : undefined}
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition",
              active
                ? mobile ? "bg-primary text-white" : "bg-white text-[#2b1207] shadow-md"
                : mobile ? "text-slate-700 hover:bg-secondary" : "text-white/65 hover:bg-white/10 hover:text-white",
            )}
          >
            <item.icon className="size-[1.1rem]" />
            {item.label}
          </Link>
        );
        })}
      </div>)}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[#f6f7fb] md:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-hidden bg-[#2b1207] md:flex">
        <div className="border-b border-white/10 px-4 py-4">
          <div className="rounded-xl bg-white px-3 py-2"><img src="/satwika-wordmark.svg" alt="Satwika Book Store" className="h-12 w-full object-contain" /></div>
          <p className="mt-2 text-center text-xs text-white/50">Store administration</p>
        </div>
        {navigation()}
        <div className="space-y-2 border-t border-white/10 p-3">
          <Link to="/" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-white/65 hover:bg-white/10 hover:text-white"><Eye className="size-4" />View storefront</Link>
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold text-white/65 hover:bg-white/10 hover:text-white"
            onClick={async () => { await adminSignOut(); window.location.href = "/admin/login"; }}
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:hidden">
          <div className="flex items-center gap-2.5"><img src="/satwika-mark.svg" alt="" className="size-10 rounded-lg" /><span><strong className="block text-sm">Satwika Book Store</strong><span className="block text-[0.65rem] text-muted-foreground">Admin</span></span></div>
          <button type="button" onClick={() => setMobileOpen((open) => !open)} className="rounded-lg border p-2" aria-label={mobileOpen ? "Close admin menu" : "Open admin menu"}>{mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}</button>
        </header>
        {mobileOpen && <div className="fixed inset-x-0 top-16 z-30 max-h-[calc(100vh-4rem)] overflow-y-auto border-b bg-white shadow-xl md:hidden">{navigation(true)}<div className="border-t p-3"><Link to="/" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold"><Eye className="size-4" />View storefront</Link></div></div>}

        <div className="hidden h-16 items-center gap-4 border-b bg-white px-6 md:flex">
          <div className="relative max-w-xl flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search orders, books, SKU or ISBN" className="h-10 w-full rounded-xl border bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-primary" />{searchResults.length > 0 && <div className="absolute left-0 right-0 top-12 z-50 rounded-xl border bg-white p-2 shadow-xl">{searchResults.map((result) => <Link key={`${result.type}-${result.id}`} to={result.link} onClick={() => setSearchTerm("")} className="block rounded-lg px-3 py-2 hover:bg-slate-50"><span className="block text-sm font-bold">{result.label}</span><span className="block text-xs text-muted-foreground">{result.meta}</span></Link>)}</div>}</div>
          <button type="button" onClick={() => setNoticeOpen((open) => !open)} className="relative rounded-xl border p-2.5" aria-label="Notifications"><Bell className="size-4" />{notifications.some((n) => !n.read_at) && <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-red-600 text-[10px] text-white">{notifications.filter((n) => !n.read_at).length}</span>}</button>
          {noticeOpen && <div className="absolute right-6 top-14 z-50 w-80 rounded-xl border bg-white p-2 shadow-xl"><div className="flex items-center justify-between border-b px-3 py-2"><span className="text-xs font-bold uppercase text-muted-foreground">Notifications</span>{notifications.some((n) => !n.read_at) && <button type="button" className="text-xs font-bold text-primary" onClick={() => { void markAllAdminNotificationsRead(); setNotifications((items) => items.map((item) => ({ ...item, read_at: new Date().toISOString() }))); }}>Mark all read</button>}</div>{notifications.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No notifications yet.</p> : notifications.slice(0, 6).map((n) => <button key={n.id} type="button" onClick={() => { void markAdminNotificationRead(n.id); setNotifications((items) => items.map((item) => item.id === n.id ? { ...item, read_at: new Date().toISOString() } : item)); }} className="block w-full rounded-lg p-3 text-left hover:bg-slate-50"><span className="block text-sm font-bold">{n.title}</span><span className="block text-xs text-muted-foreground">{n.description || ""}</span></button>)}</div>}
        </div>
        <main className="mx-auto max-w-[1500px] p-4 md:p-7 lg:p-10">{children}</main>
      </div>
    </div>
  );
}
