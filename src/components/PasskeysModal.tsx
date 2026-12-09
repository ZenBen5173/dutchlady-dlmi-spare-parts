"use client";
import { useCallback, useEffect, useState } from "react";
import { Fingerprint, Loader2, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { useApp } from "@/components/AppProvider";
import { markOfferSeen, passkeyErrorMessage, passkeysSupported } from "@/lib/passkeys";
import { supabaseBrowser } from "@/lib/supabase/client";

type Passkey = { id: string; friendly_name?: string | null; created_at: string; last_used_at?: string | null };

const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "never";

/** Add or remove the devices (passkeys) this user can sign in with by fingerprint or face. */
export function PasskeysModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useApp();
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const supported = passkeysSupported();

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser().auth.passkey.list();
    if (error) {
      setKeys([]);
      setMsg({ text: passkeyErrorMessage(error) ?? "Couldn't load your devices.", ok: false });
      return;
    }
    setKeys((data ?? []) as Passkey[]);
  }, []);

  useEffect(() => {
    if (!open) return;
    setMsg(null);
    setKeys(null);
    load();
  }, [open, load]);

  async function add() {
    setBusy("add");
    setMsg(null);
    const { error } = await supabaseBrowser().auth.registerPasskey();
    setBusy(null);
    if (error) {
      const text = passkeyErrorMessage(error);
      if (text) setMsg({ text, ok: false });
      return;
    }
    markOfferSeen(profile.id, "done");
    setMsg({ text: "This device is set up.", ok: true });
    load();
  }

  async function remove(id: string) {
    setBusy(id);
    setMsg(null);
    const { error } = await supabaseBrowser().auth.passkey.delete({ passkeyId: id });
    setBusy(null);
    if (error) {
      setMsg({ text: "Couldn't remove it. Try again.", ok: false });
      return;
    }
    setKeys((k) => k?.filter((p) => p.id !== id) ?? null);
  }

  return (
    <Modal open={open} onClose={onClose} title="Biometric sign-in">
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">Sign in with your fingerprint or face.</p>

      {keys === null ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : keys.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No devices yet
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                <Fingerprint className="size-5" />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium">{k.friendly_name || "Passkey"}</p>
                <p className="text-xs text-muted-foreground">Last used {when(k.last_used_at)}</p>
              </div>
              <button
                onClick={() => remove(k.id)}
                disabled={!!busy}
                className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                aria-label={`Remove ${k.friendly_name || "passkey"}`}
                title="Remove"
              >
                {busy === k.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {msg && (
        <p
          className={`mt-3 rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
          role={msg.ok ? "status" : "alert"}
        >
          {msg.text}
        </p>
      )}

      <button className="btn-primary mt-4 w-full" onClick={add} disabled={!supported || !!busy}>
        {busy === "add" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        {supported ? "Add this device" : "Not supported in this browser"}
      </button>
    </Modal>
  );
}
