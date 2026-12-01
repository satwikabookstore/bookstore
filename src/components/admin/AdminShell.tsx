import { Link, useRouterState } from "@tanstack/react-router";
import { Clock3, Eye, LayoutDashboard, LibraryBig, LogOut, Menu, MessageSquareHeart, Settings, ShoppingBag, Tags, Ticket, X } from "lucide-react";
import { useState } from "react";
import { adminSignOut } from "@/lib/supabase-client";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/admin/categories", label: "Categories", icon: Tags },
  { to: "/admin/products", label: "Books", icon: LibraryBig },
  { to: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { to: "/admin/orders", label: "Prospect orders", icon: Clock3, search: { view: "prospects" as const } },
  { to: "/admin/reviews", label: "Reviews", icon: MessageSquareHeart },
  { to: "/admin/coupons", label: "Coupons", icon: Ticket },
  { to: "/admin/settings", label: "Settings", icon: Settings },
] as const;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useRouterState({ select: (state) => state.location.search });
  const [mobileOpen, setMobileOpen] = useState(false);

  const navigation = (mobile = false) => (
    <nav className={cn("flex flex-col gap-1", mobile ? "p-3" : "flex-1 px-3 py-5")} aria-label="Admin navigation">
      {nav.map((item) => {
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
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#f6f7fb] md:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-[#2b1207] md:flex">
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

        <main className="mx-auto max-w-[1500px] p-4 md:p-7 lg:p-10">{children}</main>
      </div>
    </div>
  );
}
