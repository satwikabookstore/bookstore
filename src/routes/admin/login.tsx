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
      { title: "Admin login — Snacelace" },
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
    <div className="flex min-h-screen items-center justify-center bg-secondary/50 px-4">
      <form onSubmit={onSubmit} className="w-full max-w-md space-y-5 border bg-card p-8 shadow-sm">
        <div>
          <p className="text-xs tracking-wider text-muted-foreground uppercase">Snacelace</p>
          <h1 className="mt-1 font-serif text-3xl">Admin login</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in with your Supabase admin account.</p>
        </div>
        <label className="block text-xs tracking-wider uppercase">
          Email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 h-11 w-full border bg-background px-3 text-sm normal-case tracking-normal"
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
            className="mt-1 h-11 w-full border bg-background px-3 text-sm normal-case tracking-normal"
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
