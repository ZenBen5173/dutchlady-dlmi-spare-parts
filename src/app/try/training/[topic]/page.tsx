"use client";
import { Suspense } from "react";
import { notFound, useParams } from "next/navigation";

import { TopicView } from "@/components/training/TopicView";
import { topicOf } from "@/lib/training/course";

function Page() {

  const topic = topicOf(String(useParams().topic));
  if (!topic) notFound();
  return <TopicView topic={topic} base="/try/training" who="visitor" />;
}

export default function TopicPage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
