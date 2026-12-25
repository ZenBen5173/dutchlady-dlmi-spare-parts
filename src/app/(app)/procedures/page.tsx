import { redirect } from "next/navigation";

/** The procedures moved into Training. Old links still arrive there. */
export default function ProceduresPage() {
  redirect("/training#procedures");
}
