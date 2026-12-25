"use client";
import { Course } from "@/components/training/Course";
import { SAMPLES } from "@/lib/training/sop";

export default function TryTrainingPage() {
  return <Course base="/try/training" who="visitor" sops={SAMPLES} />;
}
