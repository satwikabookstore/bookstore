import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fetchAdminMe } from "@/lib/admin-api";
import { adminSignIn, getAdminSession } from "@/lib/supabase-client";

export const Route = createFileRoute("/admin/login")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Admin login — Satwika Book Store" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const session = await getAdminSession();
    if (!session) return;
    try {
      await fetchAdminMe();
    } catch {
      return;
    }
    throw redirect({ to: "/admin" });
  },
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSignIn(email.trim(), password);
      await fetchAdminMe();
      toast.success("Signed in");
      void navigate({ to: "/admin" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#2b1207] px-4 py-10">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(217,154,39,.24),transparent_40%)]" />
      <form onSubmit={onSubmit} className="relative w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-white p-7 shadow-2xl sm:p-9">
        <div>
          <img src="/satwika-logo.svg" alt="Satwika Book Store" className="mx-auto h-36 w-auto" />
          <p className="mt-5 text-center text-xs font-extrabold tracking-[0.16em] text-primary uppercase">Satwika Book Store</p>
          <h1 className="mt-2 text-3xl font-black">Admin sign in</h1>
          <p className="mt-2 text-sm text-muted-foreground">Manage categories, books, stock and customer orders.</p>
        </div>
        <label className="block text-xs tracking-wider uppercase">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm normal-case tracking-normal outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
            autoComplete="username"
          />
        </label>
        <label className="block text-xs tracking-wider uppercase">
          Password
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border bg-background px-3 text-sm normal-case tracking-normal outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
            autoComplete="current-password"
          />
        </label>
        <Button type="submit" variant="ink" size="lg" className="w-full" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
