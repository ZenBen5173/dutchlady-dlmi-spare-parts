import { Loader2 } from "lucide-react";

// Shown at once when you click to another page, so the sidebar and header stay put while the new page loads
// instead of the whole screen freezing until the server answers.
export default function Loading() {
  return (
    <div className="flex h-64 items-center justify-center text-slate-400">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}
