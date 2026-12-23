"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, KeyRound, Loader2, Mail, Pencil, UserPlus } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, Modal, PageHeader, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { PhotoField } from "@/components/PhotoField";
import { UserAvatar } from "@/components/ui/user-avatar";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLE_LABEL, type Profile, type Role } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";

const ROLES: Role[] = ["technician", "storekeeper", "buyer", "admin"];

const ROLE_TONE: Record<Role, string> = {
  admin: "bg-purple-100 text-purple-800 ring-purple-200",
  buyer: "bg-sky-100 text-sky-800 ring-sky-200",
  storekeeper: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  technician: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** One readable temporary password, e.g. "Dlmi-k3n9-x7qp" (always 8+ chars). */
function tempPassword() {
  const chunk = () => Math.random().toString(36).slice(2, 6);
  return `Dlmi-${chunk()}-${chunk()}`;
}

type UserRow = {
  id: string;
  s: Profile;
  name: string;
  username: string;
  email: string;
  role: Role;
  active: string;
};

export default function UsersPage() {
  const { can, profile: me } = useApp();
  const [users, setUsers] = useState<Profile[] | null>(null);
  const [emailOk, setEmailOk] = useState(true);
  // optional too (migration 0016): the field stays hidden until the column is there
  const [nickOk, setNickOk] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("profiles").select("*").order("role").order("full_name");
    const rows = data ?? [];
    // The email column is optional (migration 0013). If it isn't there yet, hide the field rather than error.
    if (rows.length) setEmailOk(Object.prototype.hasOwnProperty.call(rows[0], "email"));
    if (rows.length) setNickOk(Object.prototype.hasOwnProperty.call(rows[0], "nickname"));
    setUsers(rows);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const say = useCallback((msg: string, ok = true) => setToast({ msg, ok }), []);

  const setActive = useCallback(
    async (u: Profile, active: boolean) => {
      const { error } = await supabaseBrowser().from("profiles").update({ active }).eq("id", u.id);
      say(error ? errMsg(error) : active ? `${u.full_name} can sign in` : `${u.full_name} blocked`, !error);
      load();
    },
    [load, say],
  );

  const data: UserRow[] = useMemo(
    () =>
      (users ?? []).map((u) => ({
        id: u.id,
        s: u,
        name: u.full_name,
        username: u.username,
        email: u.email ?? "",
        role: u.role,
        active: u.active ? "active" : "inactive",
      })),
    [users],
  );

  const columns: ColumnDef[] = useMemo(
    () => ([
      {
        key: "name",
        label: "Name",
        type: "text",
        sortable: true,
        filterable: true,
        width: 240,
        grow: true,
        renderCell: (_v, row) => {
          const u = (row as UserRow).s;
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar username={u.username} name={u.full_name} size={32} />
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {u.full_name}
                  {u.id === me.id && <span className="ml-1.5 text-xs font-normal text-slate-400">you</span>}
                </span>
              </span>
            </div>
          );
        },
      },
      { key: "username", label: "Sign-in name", type: "text", sortable: true, filterable: true, width: 150, icon: "user", renderCell: (v) => <span className="tabular-nums">{String(v)}</span> },
      {
        key: "email",
        label: "Email",
        type: "text",
        sortable: true,
        filterable: true,
        width: 220,
        icon: "mail",
        help: "Contact email for password resets and notices. It is not the sign-in name.",
        renderCell: (v) => (v ? String(v) : <span className="text-slate-400">—</span>),
      },
      {
        key: "role",
        label: "Role",
        type: "select",
        sortable: true,
        filterable: true,
        width: 150,
        icon: "shield",
        options: ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] })),
        renderCell: (_v, row) => {
          const u = (row as UserRow).s;
          return <span className={cn("chip", ROLE_TONE[u.role])}>{ROLE_LABEL[u.role]}</span>;
        },
      },
      {
        key: "active",
        label: "Active",
        type: "select",
        align: "center",
        sortable: true,
        filterable: true,
        width: 110,
        options: [
          { value: "active", label: "Active" },
          { value: "inactive", label: "Blocked" },
        ],
        help: "Turn off to stop someone signing in without deleting their account.",
        renderCell: (_v, row) => {
          const u = (row as UserRow).s;
          return (
            <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
              <Switch checked={u.active} disabled={u.id === me.id} onChange={(v) => setActive(u, v)} label={u.active ? "Active" : "Blocked"} />
            </div>
          );
        },
      },
      {
        key: "action",
        label: "",
        type: "text",
        sortable: false,
        filterable: false,
        width: 90,
        renderCell: (_v, row) => (
          <button
            className="btn-secondary whitespace-nowrap px-2.5 py-1 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              setEditing((row as UserRow).s);
            }}
          >
            <Pencil className="size-3.5" /> Edit
          </button>
        ),
      },
    ] as ColumnDef[]).filter((c) => emailOk || c.key !== "email"),
    [me.id, setActive, emailOk],
  );

  if (!can("admin")) return <Empty title="Admins only" />;

  return (
    <div>
      <PageHeader
        title="Users"
        actions={
          <button className="btn-primary" onClick={() => setAdding(true)}>
            <UserPlus className="size-4" /> Add user
          </button>
        }
      />
      {!emailOk && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Email is turned off until the database is updated (migration 0013). You can still manage names, roles and sign-in.
        </p>
      )}
      <DataTable
        columns={columns}
        data={data}
        viewId="dlmi-users"
        onRowClick={(row) => setEditing((row as UserRow).s)}
        loading={users === null}
        canChangeType={false}
        pageSize={25}
        paginated
        exportable="dlmi-users"
        emptyState={
          <div className="card px-6 py-12 text-center text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">No users yet</p>
          </div>
        }
      />
      <AddUser open={adding} emailOk={emailOk} nickOk={nickOk} onClose={() => setAdding(false)} onDone={(msg, ok) => { say(msg, ok); load(); }} />
      <EditUser
        user={editing}
        selfId={me.id}
        emailOk={emailOk}
        nickOk={nickOk}
        onClose={() => setEditing(null)}
        onDone={(msg, ok) => { say(msg, ok); load(); }}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

/** A small on/off switch — no square checkbox. */
function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-40",
        checked ? "bg-brand-600" : "bg-slate-300",
      )}
    >
      <span className={cn("inline-block size-4 transform rounded-full bg-white shadow transition-transform", checked ? "translate-x-4" : "translate-x-0.5")} />
    </button>
  );
}

function EditUser({ user, selfId, emailOk, nickOk, onClose, onDone }: { user: Profile | null; selfId: string; emailOk: boolean; nickOk: boolean; onClose: () => void; onDone: (m: string, ok: boolean) => void }) {
  const [f, setF] = useState({ full_name: "", nickname: "", email: "", role: "technician" as Role, active: true });
  const [busy, setBusy] = useState(false);
  const [newPw, setNewPw] = useState<string | null>(null);
  const isSelf = user?.id === selfId;

  useEffect(() => {
    if (user) {
      setF({ full_name: user.full_name, nickname: user.nickname ?? "", email: user.email ?? "", role: user.role, active: user.active });
      setNewPw(null);
    }
  }, [user]);

  if (!user) return null;

  async function save() {
    setBusy(true);
    const patch: Record<string, unknown> = { full_name: f.full_name, role: isSelf ? user!.role : f.role, active: isSelf ? user!.active : f.active };
    if (emailOk) patch.email = f.email || null;
    if (nickOk) patch.nickname = f.nickname.trim() || null;
    const { error } = await supabaseBrowser().from("profiles").update(patch).eq("id", user!.id);
    setBusy(false);
    if (error) return onDone(errMsg(error), false);
    onClose();
    onDone(`${f.full_name} saved`, true);
  }

  async function reset() {
    const pw = tempPassword();
    const { error } = await supabaseBrowser().rpc("admin_set_password", { p_user_id: user!.id, p_password: pw });
    if (error) return onDone(errMsg(error), false);
    setNewPw(pw);
  }

  const mailto = `mailto:${encodeURIComponent(f.email)}?subject=${encodeURIComponent("Your DLMI Spare Parts password")}&body=${encodeURIComponent(
    `Hi ${f.full_name},\n\nYour sign-in name is "${user.username}" and your new temporary password is:\n\n${newPw ?? ""}\n\nPlease sign in and change it.\n`,
  )}`;

  return (
    <Modal open={!!user} onClose={onClose} title={`Edit ${user.full_name}`}>
      <div className="space-y-3">
        <PhotoField key={user.id} username={user.username} name={user.full_name} />
        <div>
          <label className="label">Full name</label>
          <input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
        </div>
        {nickOk && (
          <div>
            <label className="label">Nickname (used in greetings)</label>
            <input className="input" maxLength={30} placeholder="Their first name if left empty" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} />
          </div>
        )}
        <div>
          <label className="label">Sign-in name</label>
          <input className="input bg-slate-50 text-slate-500" value={user.username} disabled />
        </div>
        {emailOk && (
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" placeholder="name@company.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
        )}
        <div>
          <label className="label">Role</label>
          <select className="input" value={f.role} disabled={isSelf} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          {isSelf && <p className="mt-1 text-xs text-slate-400">You cannot change your own role.</p>}
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
          <div>
            <div className="text-sm font-medium">Active</div>
            <div className="text-xs text-slate-500">Can sign in</div>
          </div>
          <Switch checked={f.active} disabled={isSelf} onChange={(v) => setF({ ...f, active: v })} label="Active" />
        </div>

        <div className="rounded-lg border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">Reset password</div>
            <button className="btn-secondary px-2.5 py-1 text-xs" onClick={reset}>
              <KeyRound className="size-3.5" /> Generate
            </button>
          </div>
          {newPw ? (
            <div className="mt-2">
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md bg-slate-100 px-2.5 py-1.5 text-sm tracking-wide">{newPw}</code>
                <button className="btn-secondary px-2.5 py-1.5" title="Copy" onClick={() => navigator.clipboard?.writeText(newPw)}>
                  <Copy className="size-4" />
                </button>
                {f.email && (
                  <a className="btn-secondary px-2.5 py-1.5" title="Send by email" href={mailto}>
                    <Mail className="size-4" />
                  </a>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">Shown once. Copy it or email it now — give it to {f.full_name.split(" ")[0]} to sign in, then they can change it.</p>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500">Makes a new temporary password to hand over. The old one stops working straight away.</p>
          )}
        </div>

        <button className="btn-primary w-full" disabled={busy} onClick={save}>
          {busy && <Loader2 className="size-4 animate-spin" />} Save changes
        </button>
      </div>
    </Modal>
  );
}

function AddUser({ open, emailOk, nickOk, onClose, onDone }: { open: boolean; emailOk: boolean; nickOk: boolean; onClose: () => void; onDone: (m: string, ok: boolean) => void }) {
  const [f, setF] = useState({ username: "", full_name: "", nickname: "", email: "", role: "technician" as Role, password: "" });
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[a-z0-9._-]{2,30}$/i.test(f.username)) {
      onDone("Sign-in name: letters, numbers, dot, dash only", false);
      return;
    }
    setBusy(true);
    const sb = supabaseBrowser();
    const { data: newId, error } = await sb.rpc("admin_create_user", {
      p_username: f.username,
      p_full_name: f.full_name,
      p_role: f.role,
      p_password: f.password,
    });
    const extra = { ...(emailOk && f.email && { email: f.email }), ...(nickOk && f.nickname.trim() && { nickname: f.nickname.trim() }) };
    if (!error && newId && Object.keys(extra).length) {
      await sb.from("profiles").update(extra).eq("id", newId as string);
    }
    setBusy(false);
    if (!error) {
      setF({ username: "", full_name: "", nickname: "", email: "", role: "technician", password: "" });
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
        {nickOk && (
          <div>
            <label className="label">Nickname (used in greetings)</label>
            <input className="input" maxLength={30} placeholder="Their first name if left empty" value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} />
          </div>
        )}
        <div>
          <label className="label">Sign-in name</label>
          <input className="input" required autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        </div>
        {emailOk && (
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" placeholder="name@company.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
        )}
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
