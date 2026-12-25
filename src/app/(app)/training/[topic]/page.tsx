"use client";
import { Suspense } from "react";
import { notFound, useParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { TopicView } from "@/components/training/TopicView";
import { topicOf } from "@/lib/training/course";

function Page() {
  const { profile } = useApp();
  const topic = topicOf(String(useParams().topic));
  if (!topic) notFound();
  return <TopicView topic={topic} base="/training" who={profile.id} />;
}

export default function TopicPage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
