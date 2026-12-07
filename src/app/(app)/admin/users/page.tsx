"use client";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, UserPlus } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, Modal, PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLE_LABEL, type Profile, type Role } from "@/lib/types";
import { cn, errMsg, fmtDate } from "@/lib/utils";

const ROLES: Role[] = ["technician", "storekeeper", "buyer", "admin"];

export default function UsersPage() {
  const { can, profile: me } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("profiles").select("*").order("role").order("full_name");
    setUsers(data ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!can("admin")) return <Empty title="Admins only" />;

  async function update(u: Profile, patch: Partial<Profile>) {
    const { error } = await supabaseBrowser().from("profiles").update(patch).eq("id", u.id);
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Saved", ok: true });
    load();
  }

  async function resetPw(u: Profile) {
    const pw = prompt(`New password for ${u.username} (at least 8 characters)`);
    if (!pw) return;
    const { error } = await supabaseBrowser().rpc("admin_set_password", { p_user_id: u.id, p_password: pw });
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Password changed", ok: true });
  }

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Each person signs in with their own name and password"
        actions={
          <button className="btn-primary" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" /> Add user
          </button>
        }
      />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
              <th className="px-4 py-2">Name</th>
              <th className="px-2 py-2">Sign-in name</th>
              <th className="px-2 py-2">Role</th>
              <th className="px-2 py-2">Active</th>
              <th className="px-2 py-2">Added</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={cn("border-b border-slate-100 last:border-0", !u.active && "opacity-50")}>
                <td className="px-4 py-2 font-medium">{u.full_name}</td>
                <td className="px-2 py-2 font-mono text-xs">{u.username}</td>
                <td className="px-2 py-2">
                  <select
                    className="rounded-lg border border-slate-300 px-2 py-1"
                    value={u.role}
                    disabled={u.id === me.id}
                    onChange={(e) => update(u, { role: e.target.value as Role })}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-2">
                  <input type="checkbox" checked={u.active} disabled={u.id === me.id} onChange={(e) => update(u, { active: e.target.checked })} />
                </td>
                <td className="px-2 py-2 text-slate-500">{fmtDate(u.created_at)}</td>
                <td className="px-4 py-2 text-right">
                  <button className="btn-secondary px-3 py-1.5" onClick={() => resetPw(u)}>
                    <KeyRound className="size-4" /> Password
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AddUser
        open={adding}
        onClose={() => setAdding(false)}
        onDone={(msg, ok) => {
          setToast({ msg, ok });
          load();
        }}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

function AddUser({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (m: string, ok: boolean) => void }) {
  const [f, setF] = useState({ username: "", full_name: "", role: "technician" as Role, password: "" });
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[a-z0-9._-]{2,30}$/i.test(f.username)) {
      onDone("Sign-in name: letters, numbers, dot, dash only", false);
      return;
    }
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("admin_create_user", {
      p_username: f.username,
      p_full_name: f.full_name,
      p_role: f.role,
      p_password: f.password,
    });
    setBusy(false);
    if (!error) {
      setF({ username: "", full_name: "", role: "technician", password: "" });
      onClose();
    }
    onDone(error ? errMsg(error) : `${f.full_name} added`, !error);
  }
  return (
    <Modal open={open} onClose={onClose} title="Add user">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">Full name</label>
          <input className="input" required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
        </div>
        <div>
          <label className="label">Sign-in name</label>
          <input className="input" required autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        </div>
        <div>
          <label className="label">Role</label>
          <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Temporary password</label>
          <input className="input" required minLength={8} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} Create user
        </button>
      </form>
    </Modal>
  );
}
