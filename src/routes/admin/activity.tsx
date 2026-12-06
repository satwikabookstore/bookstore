import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { fetchAdminActivityLogs } from "@/lib/admin-api";

export const Route = createFileRoute("/admin/activity")({ head: () => ({ meta: [{ title: "Activity logs — Admin" }, { name: "robots", content: "noindex" }] }), component: ActivityLogs });

function ActivityLogs() {
  const [q, setQ] = useState(""); const [rows, setRows] = useState<any[]>([]); const [error, setError] = useState("");
  const load = () => { void fetchAdminActivityLogs({ q, limit: "100" }).then((data) => setRows(data.logs || [])).catch((e) => setError(e.message)); };
  useEffect(load, []);
  return <div className="space-y-6"><div><p className="text-sm font-bold text-primary">Operations</p><h1 className="mt-1 text-3xl font-black">Activity logs</h1><p className="mt-2 text-sm text-muted-foreground">Append-only administrator changes across Seller Hub.</p></div><div className="flex gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action or entity" className="h-10 flex-1 rounded-xl border bg-white px-3 text-sm" /><button type="button" onClick={load} className="rounded-xl bg-primary px-4 text-sm font-bold text-white">Search</button></div>{error && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</p>}<div className="overflow-x-auto rounded-2xl border bg-white shadow-sm"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b bg-slate-50 text-xs uppercase text-muted-foreground"><th className="p-4">Time</th><th className="p-4">Action</th><th className="p-4">Entity</th><th className="p-4">Reason</th><th className="p-4">Correlation</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-b last:border-0"><td className="p-4 text-muted-foreground">{new Date(row.created_at).toLocaleString("en-IN")}</td><td className="p-4 font-bold">{row.action}</td><td className="p-4">{row.entity_type || "—"} {row.entity_id || ""}</td><td className="p-4">{row.reason || "—"}</td><td className="p-4 text-xs text-muted-foreground">{row.correlation_ref || "—"}</td></tr>)}</tbody></table>{!rows.length && <p className="p-6 text-sm text-muted-foreground">No activity logs found.</p>}</div></div>;
}
