import { CountSession } from "@/components/count/CountSession";

export default async function CountSessionPage({ params }: { params: Promise<{ id: string }> }) {
  return <CountSession id={Number((await params).id)} />;
}
