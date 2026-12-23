"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { PartImage } from "@/components/ui";
import { tween } from "@/lib/motion";

/** A table row that opens its part: photo and name first, the other cells as children. */
export function PartRow({ id, name, image, index, children }: { id: number; name: string; image: string | null; index: number; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <motion.tr
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...tween("base"), delay: index * 0.03 }}
      onClick={() => router.push(`/parts/${id}`)}
      className="group cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50"
    >
      <td className="w-full max-w-0 py-2 pr-2 pl-4">
        <div className="flex items-center gap-3">
          <PartImage path={image} className="size-12 transition-transform duration-300 group-hover:scale-105" />
          <Link href={`/parts/${id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium hover:underline">
            {name}
          </Link>
        </div>
      </td>
      {children}
    </motion.tr>
  );
}
