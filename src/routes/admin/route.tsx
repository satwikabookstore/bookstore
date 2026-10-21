import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";
import { fetchAdminMe } from "@/lib/admin-api";
import { getAdminSession } from "@/lib/supabase-client";

export const Route = createFileRoute("/admin")({
  // Admin auth uses browser storage — skip SSR for this segment
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (location.pathname.startsWith("/admin/login")) return;
    // beforeLoad can still run on the server during navigation; never touch storage there
    if (typeof window === "undefined") return;
    const session = await getAdminSession();
    if (!session) throw redirect({ to: "/admin/login" });
    try {
      await fetchAdminMe();
    } catch {
      throw redirect({ to: "/admin/login" });
    }
  },
  component: AdminLayout,
});

function AdminLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (pathname.startsWith("/admin/login")) {
    return <Outlet />;
  }
  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}
