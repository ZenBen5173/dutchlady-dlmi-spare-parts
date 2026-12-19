import { redirect } from "next/navigation";

// Restock moved to Purchasing > Restock as orders. Old links (notifications, ?part= from Planning) still land there.
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  const { part } = await searchParams;
  redirect(part ? `/purchasing/orders?part=${encodeURIComponent(part)}` : "/purchasing/orders");
}
