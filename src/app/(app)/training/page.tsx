"use client";
import { useApp } from "@/components/AppProvider";
import { Course } from "@/components/training/Course";

export default function TrainingPage() {
  return <Course base="/training" who={useApp().profile.id} />;
}
