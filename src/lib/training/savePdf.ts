import type { Procedure } from "./sop";

async function make(rows: Procedure[]) {
  const { sopPdf } = await import("./sopPdf");
  return URL.createObjectURL(new Blob([(await sopPdf(rows)) as BlobPart], { type: "application/pdf" }));
}

export async function savePdf(rows: Procedure[], name: string) {
  const url = await make(rows);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Opens the browser's print window with the same PDF. */
export async function printPdf(rows: Procedure[]) {
  const url = await make(rows);
  document.getElementById("print-pdf")?.remove();
  const f = document.createElement("iframe");
  f.id = "print-pdf";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  f.src = url;
  f.onload = () => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
  };
  document.body.append(f);
}
