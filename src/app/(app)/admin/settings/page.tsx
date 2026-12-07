"use client";
import { useEffect, useState } from "react";
import { Database, FlaskConical, Loader2, MessageSquare, Save, Send, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg, fmtDate } from "@/lib/utils";

export default function SettingsPage() {
  const { can, reloadLookups } = useApp();
  const [teams, setTeams] = useState("");
  const [appUrl, setAppUrl] = useState("");
  const [demo, setDemo] = useState<{ loaded_at: string | null; movements: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const say = (msg: string, ok = true) => setToast({ msg, ok });

  const load = async () => {
    const sb = supabaseBrowser();
    const [s, d] = await Promise.all([sb.from("app_settings").select("key, value"), sb.rpc("demo_status")]);
    const map = new Map((s.data ?? []).map((r) => [r.key, r.value ?? ""]));
    setTeams(map.get("teams_webhook_url") ?? "");
    setAppUrl(map.get("app_url") ?? (typeof window !== "undefined" ? window.location.origin : ""));
    setDemo(d.data);
  };
  useEffect(() => {
    load();
  }, []);

  if (!can("admin")) return <Empty title="Admins only" />;

  async function saveTeams() {
    if (teams && !/^https:\/\//.test(teams)) return say("The webhook address must start with https://", false);
    setBusy("teams");
    const { error } = await supabaseBrowser()
      .from("app_settings")
      .upsert([
        { key: "teams_webhook_url", value: teams.trim(), updated_at: new Date().toISOString() },
        { key: "app_url", value: appUrl.trim(), updated_at: new Date().toISOString() },
      ]);
    setBusy(null);
    if (error) say(errMsg(error), false);
    else say("Saved");
  }
  async function testTeams() {
    setBusy("test");
    const { data, error } = await supabaseBrowser().rpc("admin_test_teams");
    setBusy(null);
    if (error) say(errMsg(error), false);
    else if (data == null) say("Save a webhook address first", false);
    else say("Test message sent. Check the Teams channel.");
  }
  async function demoAction(kind: "generate" | "clear") {
    if (kind === "clear" && !confirm("Remove all simulated history, placeholder suppliers, estimated prices and demo kits/plans?")) return;
    setBusy(kind);
    const { data, error } = await supabaseBrowser().rpc(kind === "generate" ? "admin_generate_demo" : "admin_clear_demo");
    setBusy(null);
    if (error) return say(errMsg(error), false);
    say(kind === "generate" ? `Demo data created (${data.movements_added} simulated movements)` : `Demo data removed (${data.movements_removed} movements)`);
    await reloadLookups();
    load();
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" subtitle="Alerts, demo data and reporting" />

      <section className="card p-4">
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          <FlaskConical className="size-5 text-brand-600" /> Demo data
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          The real logbook only has a few weeks of records, which is not enough to show forecasting, wear cycles, kits or warranty
          checks. Demo data adds one year of <b>simulated</b> usage, placeholder suppliers with assumed lead times, estimated prices
          and a sample service plan. Everything simulated is labelled and can be removed in one click. Real stock levels are not
          changed.
        </p>
        <div className="mb-3 text-sm">
          Status:{" "}
          {demo?.loaded_at ? (
            <b className="text-amber-700">
              loaded {fmtDate(demo.loaded_at, true)} · {demo.movements} simulated movements
            </b>
          ) : (
            <b>not loaded</b>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => demoAction("generate")} disabled={!!busy}>
            {busy === "generate" ? <Loader2 className="size-4 animate-spin" /> : <FlaskConical className="size-4" />}
            {demo?.loaded_at ? "Regenerate demo data" : "Create demo data"}
          </button>
          {demo?.loaded_at && (
            <button className="btn-danger" onClick={() => demoAction("clear")} disabled={!!busy}>
              {busy === "clear" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Remove demo data
            </button>
          )}
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          <MessageSquare className="size-5 text-brand-600" /> Microsoft Teams alerts
        </h2>
        <p className="mb-3 text-sm text-slate-600">
          When a part runs low, a card is posted to a Teams channel. In Teams: channel ⋯ → Workflows → “Post to a channel when a
          webhook request is received”, then paste the address it gives you here.
        </p>
        <label className="label">Webhook address</label>
        <input className="input mb-2 font-mono text-xs" placeholder="https://…" value={teams} onChange={(e) => setTeams(e.target.value)} />
        <label className="label">App address (for the “Open in app” button)</label>
        <input className="input mb-3 font-mono text-xs" value={appUrl} onChange={(e) => setAppUrl(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn-primary" onClick={saveTeams} disabled={!!busy}>
            <Save className="size-4" /> Save
          </button>
          <button className="btn-secondary" onClick={testTeams} disabled={!!busy || !teams}>
            {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send test
          </button>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          <Database className="size-5 text-brand-600" /> Power BI
        </h2>
        <p className="mb-2 text-sm text-slate-600">
          Power BI connects straight to the database with a read-only login called <code>powerbi_reader</code>. It can read parts,
          movements, tasks and the forecast views, and cannot change anything. Set its password once in the Supabase SQL editor,
          then in Power BI choose <i>Get data → PostgreSQL</i>:
        </p>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-600">
          <li>Server: the Session pooler host from Supabase → Connect (port 5432)</li>
          <li>Database: postgres</li>
          <li>
            User: <code>powerbi_reader.&lt;project ref&gt;</code>
          </li>
          <li>Useful views: part_risk, reorder_suggestions, weekly_usage, usage_by_part, dead_stock, warranty_candidates</li>
        </ul>
      </section>

      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
