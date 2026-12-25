"use client";
import { useApp } from "@/components/AppProvider";
import { Course } from "@/components/training/Course";
import { useSops } from "@/lib/training/useSops";

export default function TrainingPage() {
  return <Course base="/training" who={useApp().profile.id} sops={useSops().rows} />;
}
