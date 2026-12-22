"use client";
import { useRef, useState } from "react";
import { ImageUp, Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Supplier } from "@/lib/types";
import { errMsg } from "@/lib/utils";
import { SupplierLogo } from "./SupplierLogo";

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** Upload, replace or remove a supplier's logo. Saves straight away. Admins only (the photo bucket only lets admins write). */
export function LogoField({
  supplier,
  onChange,
  onError,
}: {
  supplier: Supplier;
  onChange: (path: string | null) => void;
  onError: (msg: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function set(file: File | null) {
    if (file && !TYPES[file.type]) return onError("Use a PNG, JPG or WebP picture");
    setBusy(true);
    const sb = supabaseBrowser();
    const bucket = sb.storage.from("part-images");
    // a new name each time, because signed URLs and the browser cache both hold on to the old picture
    const path = file ? `logos/${supplier.id}-${Date.now()}.${TYPES[file.type]}` : null;
    try {
      if (file && path) {
        const { error } = await bucket.upload(path, file, { contentType: file.type });
        if (error) throw error;
      }
      const { error } = await sb.from("suppliers").update({ logo_path: path }).eq("id", supplier.id);
      if (error) {
        if (path) await bucket.remove([path]);
        throw error;
      }
      if (supplier.logo_path) await bucket.remove([supplier.logo_path]);
      onChange(path);
    } catch (e) {
      onError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <SupplierLogo name={supplier.name} path={supplier.logo_path} className="h-16 w-28 rounded-xl p-2 text-2xl" />
      <input
        ref={input}
        type="file"
        accept={Object.keys(TYPES).join(",")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) set(file);
        }}
      />
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
        {supplier.logo_path ? "Change logo" : "Add logo"}
      </button>
      {supplier.logo_path && (
        <button type="button" className="text-sm text-muted-foreground hover:text-foreground" disabled={busy} onClick={() => set(null)}>
          Remove
        </button>
      )}
    </div>
  );
}
