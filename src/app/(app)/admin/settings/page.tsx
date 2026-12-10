"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Loader2, Save, Send } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, PageHeader, Toast } from "@/components/ui";
import { Switch } from "@/components/ui/switch";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errMsg } from "@/lib/utils";

type Id = "teams" | "gmail" | "powerbi";
// Gmail and Power BI have no connection behind their switch yet: it only remembers its place on this device.
const PREVIEW_KEY = "dlmi-connectors";
const NAME: Record<Id, string> = { teams: "Microsoft Teams", gmail: "Gmail", powerbi: "Power BI" };

export default function SettingsPage() {
  const { can } = useApp();
  if (!can("admin")) return <Empty title="Admins only" />;
  return <Settings />;
}

function Settings() {
  const [webhook, setWebhook] = useState("");
  const [appUrl, setAppUrl] = useState("");
  // null until loaded, so a switch is never shown in the wrong place
  const [teamsOn, setTeamsOn] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<{ gmail?: boolean; powerbi?: boolean }>({});
  const [open, setOpen] = useState<Id | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const say = (msg: string, ok = true) => setToast({ msg, ok });

  useEffect(() => {
    (async () => {
      const { data, error } = await supabaseBrowser().from("app_settings").select("key, value");
      if (error) return setToast({ msg: errMsg(error), ok: false });
      const map = new Map((data ?? []).map((r) => [r.key as string, (r.value as string | null) ?? ""]));
      const live = map.get("teams_webhook_url") ?? "";
      setWebhook(live || (map.get("teams_webhook_paused") ?? ""));
      setTeamsOn(!!live);
      setAppUrl(map.get("app_url") ?? window.location.origin);
    })();
    try {
      setPreview(JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? "{}") ?? {});
    } catch {
      // storage unavailable or corrupt: both start off
    }
  }, []);

  /** The database sends alerts whenever `teams_webhook_url` has an address, so off means keeping it under another key. */
  async function saveTeams(on: boolean) {
    const url = webhook.trim();
    if (url && !/^https:\/\//.test(url)) return say("The webhook address must start with https://", false);
    if (on && !url) {
      setOpen("teams");
      return say("Add the webhook address first", false);
    }
    setBusy("teams");
    const updated_at = new Date().toISOString();
    const { error } = await supabaseBrowser()
      .from("app_settings")
      .upsert([
        { key: "teams_webhook_url", value: on ? url : "", updated_at },
        { key: "teams_webhook_paused", value: on ? "" : url, updated_at },
        { key: "app_url", value: appUrl.trim(), updated_at },
      ]);
    setBusy(null);
    if (error) return say(errMsg(error), false);
    setTeamsOn(on);
    say(on ? "Teams alerts are on" : "Teams alerts are off");
  }

  async function testTeams() {
    setBusy("test");
    const { data, error } = await supabaseBrowser().rpc("admin_test_teams");
    setBusy(null);
    if (error) say(errMsg(error), false);
    else if (data == null) say("Turn Teams on first", false);
    else say("Test message sent. Check the Teams channel.");
  }

  function flip(id: "gmail" | "powerbi", on: boolean) {
    const next = { ...preview, [id]: on };
    setPreview(next);
    try {
      localStorage.setItem(PREVIEW_KEY, JSON.stringify(next));
    } catch {
      // private mode: it lasts until the page closes
    }
    if (on) say(`${NAME[id]} connection is coming soon`);
  }

  const details: Partial<Record<Id, React.ReactNode>> = {
    teams: (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveTeams(true);
        }}
      >
        <label className="label" htmlFor="webhook">
          Webhook address
        </label>
        <input id="webhook" className="input mb-3 text-xs" placeholder="https://…" value={webhook} onChange={(e) => setWebhook(e.target.value)} />
        <label className="label" htmlFor="app-url">
          App address
        </label>
        <input id="app-url" className="input mb-3 text-xs" value={appUrl} onChange={(e) => setAppUrl(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn-primary" disabled={!!busy}>
            {busy === "teams" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save
          </button>
          <button type="button" className="btn-secondary" onClick={testTeams} disabled={!!busy || !teamsOn}>
            {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send test
          </button>
        </div>
      </form>
    ),
    powerbi: (
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {[
          ["Source", "PostgreSQL"],
          ["Server", "Supabase session pooler, port 5432"],
          ["Database", "postgres"],
          ["User", "powerbi_reader.<project ref>"],
          ["Tables", "part_risk, reorder_suggestions, weekly_usage, usage_by_part, dead_stock, warranty_candidates"],
        ].map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="[overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
      </dl>
    ),
  };

  const rows: { id: Id; mark: React.ReactNode; on: boolean; ready: boolean; set: (on: boolean) => void }[] = [
    { id: "teams", mark: <TeamsMark />, on: !!teamsOn, ready: teamsOn !== null && busy === null, set: saveTeams },
    { id: "gmail", mark: <GmailMark />, on: !!preview.gmail, ready: true, set: (on) => flip("gmail", on) },
    { id: "powerbi", mark: <PowerBiMark />, on: !!preview.powerbi, ready: true, set: (on) => flip("powerbi", on) },
  ];

  return (
    <div>
      <PageHeader title="Settings" />
      <section className="card max-w-xl p-2">
        <h2 className="px-3 pt-2 pb-1 text-sm font-medium text-muted-foreground">Connectors</h2>
        <ul>
          {rows.map((r, i) => {
            const shown = open === r.id;
            const name = (
              <>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-card shadow-xs">{r.mark}</span>
                <span className="truncate font-medium">{NAME[r.id]}</span>
              </>
            );
            return (
              <motion.li key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("base"), delay: i * 0.05 }}>
                <div className="flex items-center gap-3 rounded-lg px-3 transition-colors hover:bg-muted/60">
                  {details[r.id] ? (
                    <button
                      type="button"
                      aria-expanded={shown}
                      onClick={() => setOpen(shown ? null : r.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {name}
                      <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", shown && "rotate-180")} />
                    </button>
                  ) : (
                    <span className="flex min-w-0 flex-1 items-center gap-3 py-2.5">{name}</span>
                  )}
                  <Switch checked={r.on} disabled={!r.ready} onCheckedChange={r.set} aria-label={NAME[r.id]} />
                </div>
                <AnimatePresence initial={false}>
                  {shown && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={tween("base")} className="overflow-hidden">
                      <div className="px-3 pt-1 pb-4 pl-14">{details[r.id]}</div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </ul>
      </section>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

function TeamsMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <circle cx="19" cy="7.5" r="2.2" fill="#5059C9" />
      <path d="M16 10.5h5.2c.7 0 1.3.6 1.3 1.3v3.9a3.2 3.2 0 0 1-3.2 3.2H16z" fill="#5059C9" />
      <circle cx="13.2" cy="5.4" r="3.1" fill="#7B83EB" />
      <path d="M7.5 10h9.2c.7 0 1.3.6 1.3 1.3v4.9a5.2 5.2 0 0 1-10.5 0z" fill="#7B83EB" />
      <rect x="1.5" y="6.5" width="11" height="11" rx="1.4" fill="#4B53BC" />
      <path d="M4.3 9.2h5.4v1.5H7.8v5H6.2v-5H4.3z" fill="#fff" />
    </svg>
  );
}
function GmailMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path d="M2 18.5V7l4.5 3.4V20h-3A1.5 1.5 0 0 1 2 18.5z" fill="#4285F4" />
      <path d="M17.5 20v-9.6L22 7v11.5a1.5 1.5 0 0 1-1.5 1.5z" fill="#34A853" />
      <path d="M17.5 5.5v4.9L22 7V6.3c0-2-2.2-3-3.8-1.9z" fill="#FBBC04" />
      <path d="M6.5 10.4V5.5L12 9.6l5.5-4.1v4.9L12 14.5z" fill="#EA4335" />
      <path d="M2 6.3V7l4.5 3.4V5.5l-.7-1.1C4.2 3.3 2 4.4 2 6.3z" fill="#C5221F" />
    </svg>
  );
}
function PowerBiMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <rect x="14" y="2" width="6.5" height="20" rx="1.2" fill="#E6AD10" />
      <rect x="8.7" y="7" width="6.5" height="15" rx="1.2" fill="#F2C811" />
      <rect x="3.5" y="12" width="6.5" height="10" rx="1.2" fill="#F9E589" />
    </svg>
  );
}
