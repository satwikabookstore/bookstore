import { createFileRoute, Link } from "@tanstack/react-router";
import { BookOpenCheck, LogOut, PackageSearch, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  customerSignIn,
  customerSignOut,
  customerSignUp,
  getCustomerSession,
  hasSupabaseBrowser,
} from "@/lib/supabase-client";

export const Route = createFileRoute("/account")({
  ssr: false,
  head: () => ({ meta: [{ title: "Account — Satwika Book Store" }, { name: "description", content: "Sign in or create your Satwika Book Store account." }] }),
  component: AccountPage,
});

type SessionInfo = { email: string; name: string } | null;

function AccountPage() {
  const [session, setSession] = useState<SessionInfo>(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  useEffect(() => {
    getCustomerSession()
      .then((value) => setSession(value ? {
        email: value.user.email || "",
        name: String(value.user.user_metadata?.name || value.user.email?.split("@")[0] || "Reader"),
      } : null))
      .finally(() => setChecking(false));
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (form.password.length < 6) {
      toast.error("Password must have at least 6 characters");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const value = await customerSignIn(form.email.trim(), form.password);
        setSession({ email: value?.user.email || form.email.trim(), name: String(value?.user.user_metadata?.name || form.email.split("@")[0]) });
        toast.success("Welcome back");
      } else {
        const data = await customerSignUp(form.email.trim(), form.password, form.name);
        if (data.session) {
          setSession({ email: data.user?.email || form.email.trim(), name: form.name.trim() || "Reader" });
          toast.success("Account created");
        } else {
          toast.success("Check your email to confirm your account");
          setMode("login");
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Account request failed");
    } finally {
      setBusy(false);
    }
  };

  if (checking) return <div className="min-h-[60vh] py-32 text-center text-muted-foreground">Checking your account…</div>;

  if (session) {
    return (
      <div className="mx-auto min-h-[60vh] max-w-3xl px-4 py-14">
        <div className="rounded-3xl border bg-white p-7 shadow-sm sm:p-10">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><UserRound className="size-7" /></span>
          <p className="mt-5 text-sm font-bold text-primary">Reader account</p>
          <h1 className="mt-1 text-3xl font-black">Hello, {session.name}</h1>
          <p className="mt-2 text-muted-foreground">Signed in as {session.email}</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            <Link to="/track" className="rounded-2xl border bg-secondary/40 p-5 transition hover:border-primary"><PackageSearch className="size-6 text-primary" /><strong className="mt-3 block">Track an order</strong><span className="mt-1 block text-sm text-muted-foreground">Use your order number and phone.</span></Link>
            <Link to="/wishlist" className="rounded-2xl border bg-secondary/40 p-5 transition hover:border-primary"><BookOpenCheck className="size-6 text-primary" /><strong className="mt-3 block">Open wishlist</strong><span className="mt-1 block text-sm text-muted-foreground">Return to the books you saved.</span></Link>
          </div>
          <Button type="button" variant="outline" className="mt-7" onClick={async () => { await customerSignOut(); setSession(null); toast.success("Signed out"); }}><LogOut className="size-4" />Sign out</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid min-h-[65vh] max-w-5xl items-center gap-10 px-4 py-14 lg:grid-cols-2">
      <div className="rounded-3xl bg-[#2b1207] p-8 text-white lg:p-10"><span className="flex size-12 items-center justify-center rounded-xl bg-white text-primary"><BookOpenCheck className="size-7" /></span><p className="mt-7 text-sm font-bold text-amber-300">Your reading space</p><h1 className="mt-2 text-4xl font-black">Save books and return anytime.</h1><p className="mt-4 leading-7 text-white/65">Create an account for a smoother bookstore experience. You can still shop and track orders without signing in.</p></div>
      <form onSubmit={submit} className="rounded-3xl border bg-white p-7 shadow-sm sm:p-9">
        <div className="flex rounded-xl bg-secondary p-1"><button type="button" onClick={() => setMode("login")} className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold ${mode === "login" ? "bg-white text-primary shadow-sm" : "text-muted-foreground"}`}>Login</button><button type="button" onClick={() => setMode("register")} className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-bold ${mode === "register" ? "bg-white text-primary shadow-sm" : "text-muted-foreground"}`}>Create account</button></div>
        <h2 className="mt-7 text-2xl font-black">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        {!hasSupabaseBrowser() && <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Customer accounts become available after the project’s Supabase variables are configured. Shopping and checkout still work without an account.</p>}
        <div className="mt-6 space-y-4">
          {mode === "register" && <label className="admin-label">Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="admin-input" autoComplete="name" /></label>}
          <label className="admin-label">Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="admin-input" autoComplete="email" /></label>
          <label className="admin-label">Password<input required type="password" minLength={6} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} className="admin-input" autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
        </div>
        <Button type="submit" variant="ink" size="lg" className="mt-6 w-full" disabled={busy || !hasSupabaseBrowser()}>{busy ? "Please wait…" : mode === "login" ? "Login" : "Create account"}</Button>
      </form>
    </div>
  );
}
