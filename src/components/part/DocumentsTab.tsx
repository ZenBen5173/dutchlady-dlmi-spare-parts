"use client";
import { useEffect, useState } from "react";
import { BadgeCheck, BookOpen, DraftingCompass, ExternalLink, FileText, Image as ImageIcon, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Loading, TabHeader } from "@/components/planning/common";
import { Modal } from "@/components/ui";
import { useImageUrl } from "@/lib/images";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { errMsg, fmtDate } from "@/lib/utils";
import type { PartDocument } from "./usePartData";

const KIND: Record<PartDocument["kind"], { label: string; icon: React.ElementType }> = {
  manual: { label: "Manual page", icon: BookOpen },
  drawing: { label: "Drawing", icon: DraftingCompass },
  photo: { label: "Photo", icon: ImageIcon },
  certificate: { label: "Certificate", icon: BadgeCheck },
  other: { label: "Other", icon: FileText },
};
const BUCKET = "part-documents";
const MAX_MB = 20;
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function DocumentsTab({ part, documents, missing, reload, say }: { part: Part; documents: PartDocument[] | null; missing: boolean; reload: () => void; say: (msg: string, ok: boolean) => void }) {
  const { can } = useApp();
  const photo = useImageUrl(part.image_path);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [adding, setAdding] = useState(false);
  const editable = can("buyer", "admin") && !missing;

  // files are private, so each one needs a signed link
  useEffect(() => {
    const paths = (documents ?? []).map((d) => d.file_path).filter((p): p is string => !!p);
    if (!paths.length) return;
    let alive = true;
    supabaseBrowser()
      .storage.from(BUCKET)
      .createSignedUrls(paths, 6 * 3600)
      .then(({ data }) => alive && setUrls(new Map((data ?? []).flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])))));
    return () => {
      alive = false;
    };
  }, [documents]);

  if (!documents) return <Loading />;

  async function remove(d: PartDocument) {
    if (!confirm(`Remove "${d.title}"?`)) return;
    const sb = supabaseBrowser();
    const { error } = await sb.from("part_documents").delete().eq("id", d.id);
    if (!error && d.file_path) await sb.storage.from(BUCKET).remove([d.file_path]);
    say(error ? errMsg(error) : "Document removed", !error);
    reload();
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TabHeader title="Documents" line="Manual pages, drawings, photos and certificates for this part.">
          <p>Upload a PDF or picture up to {MAX_MB} MB, or link to a page on the web.</p>
          <p>Papers of an order are kept with that order. Open it from Stock movement.</p>
        </TabHeader>
        {editable && (
          <button className="btn-secondary" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add document
          </button>
        )}
      </div>
      {part.image_path || documents.length ? (
        <ul className="divide-y divide-border">
          {part.image_path && <Item icon={ImageIcon} thumb={photo} title="Part photo" detail="Photo" href={photo} />}
          {documents.map((d) => (
            <Item
              key={d.id}
              icon={KIND[d.kind].icon}
              title={d.title}
              detail={[KIND[d.kind].label, d.page && `page ${d.page}`, `added ${fmtDate(d.created_at)}`].filter(Boolean).join(", ")}
              thumb={d.file_path && !d.file_path.endsWith(".pdf") ? urls.get(d.file_path) : null}
              href={d.url ?? (d.file_path ? urls.get(d.file_path) : null)}
              onRemove={editable ? () => remove(d) : undefined}
            />
          ))}
        </ul>
      ) : (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-medium">No documents yet</p>
          {editable && <p className="mt-1 text-sm text-muted-foreground">Add the manual page or drawing people look for most.</p>}
        </div>
      )}
      {missing && <p className="mt-3 text-sm text-muted-foreground">Adding documents needs database update 0017. An admin can run it in Supabase.</p>}
      <AddDocument
        partId={part.id}
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={() => {
          say("Document added", true);
          reload();
        }}
      />
    </>
  );
}

function Item({ icon: Icon, thumb, title, detail, href, onRemove }: { icon: React.ElementType; thumb?: string | null; title: string; detail: string; href?: string | null; onRemove?: () => void }) {
  const body = (
    <>
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Icon className="size-6" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium group-hover:underline">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      {href && <ExternalLink className="size-4 shrink-0 text-muted-foreground" />}
    </>
  );
  return (
    <li className="flex items-center gap-2 py-2.5 text-sm">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {body}
        </a>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-3">{body}</span>
      )}
      {onRemove && (
        <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600" onClick={onRemove} aria-label={`Remove ${title}`}>
          <Trash2 className="size-4" />
        </button>
      )}
    </li>
  );
}

function AddDocument({ partId, open, onClose, onSaved }: { partId: number; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ title: "", kind: "manual" as PartDocument["kind"], page: "", url: "" });
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState<"file" | "link">("file");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setV({ title: "", kind: "manual", page: "", url: "" });
    setFile(null);
    setFrom("file");
    setError(null);
  }, [open]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const sb = supabaseBrowser();
    let path: string | null = null;
    if (from === "file") {
      if (!file) return setError("Choose a file first.");
      if (!EXT[file.type]) return setError("Use a PDF, JPG, PNG or WebP file.");
      if (file.size > MAX_MB * 1024 * 1024) return setError(`This file is over ${MAX_MB} MB.`);
      path = `${partId}/${crypto.randomUUID()}.${EXT[file.type]}`;
    } else if (!/^https?:\/\/\S+$/i.test(v.url.trim())) return setError("Start the link with https://");
    setBusy(true);
    if (path) {
      const up = await sb.storage.from(BUCKET).upload(path, file!, { contentType: file!.type });
      if (up.error) {
        setBusy(false);
        return setError(errMsg(up.error));
      }
    }
    const { error } = await sb.from("part_documents").insert({
      part_id: partId,
      title: v.title.trim(),
      kind: v.kind,
      page: v.page.trim() || null,
      file_path: path,
      url: path ? null : v.url.trim(),
    });
    if (error && path) await sb.storage.from(BUCKET).remove([path]);
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="Add a document">
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <label className="col-span-2">
          <span className="label">Name</span>
          <input className="input" required placeholder="Jaw system, exploded view" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
        </label>
        <label>
          <span className="label">Kind</span>
          <select className="input" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as PartDocument["kind"] })}>
            {Object.entries(KIND).map(([k, d]) => (
              <option key={k} value={k}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Page</span>
          <input className="input" placeholder="42" value={v.page} onChange={(e) => setV({ ...v, page: e.target.value })} />
        </label>
        <div className="col-span-2 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm" role="group" aria-label="Where the document is">
          {(["file", "link"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={from === f} onClick={() => setFrom(f)} className={from === f ? "rounded-md bg-card py-1.5 font-medium shadow-xs" : "rounded-md py-1.5 text-muted-foreground"}>
              {f === "file" ? "Upload a file" : "Web link"}
            </button>
          ))}
        </div>
        {from === "file" ? (
          <label className="col-span-2">
            <span className="label">PDF or picture</span>
            <input className="input" type="file" accept={Object.keys(EXT).join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        ) : (
          <label className="col-span-2">
            <span className="label">Link</span>
            <input className="input" type="url" placeholder="https://" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} />
          </label>
        )}
        {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary col-span-2" disabled={busy || !v.title.trim()}>
          {busy ? "Saving…" : "Add document"}
        </button>
      </form>
    </Modal>
  );
}
