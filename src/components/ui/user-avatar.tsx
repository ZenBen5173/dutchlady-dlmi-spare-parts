"use client";
import { AnimatePresence, motion } from "motion/react";
import { PersonAvatar } from "@/components/person-avatar";
import { useAvatarUrl } from "@/lib/avatars";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * The library's Profile Photo circle, fed by username: the uploaded photo, else the demo photo in
 * /avatars/<username>.jpg, else initials. A new photo springs in over the old one.
 */
export function UserAvatar({
  username,
  name,
  size = 32,
  className,
}: {
  username?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const uploaded = useAvatarUrl(username);
  const box = { width: size, height: size };
  // still looking: a blank circle, so the demo photo or initials don't flash up before the real photo
  if (uploaded === undefined) return <span aria-hidden className={cn("block shrink-0 rounded-full bg-muted", className)} style={box} />;
  const src = uploaded ?? (username ? `/avatars/${username}.jpg` : null);
  return (
    <span className={cn("relative grid shrink-0", className)} style={{ ...box, fontSize: Math.max(12, Math.round(size * 0.36)) }}>
      <AnimatePresence initial={false}>
        <motion.span
          key={src ?? "initials"}
          className="col-start-1 row-start-1 grid"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={SPRING.snappy}
        >
          <PersonAvatar name={name} src={src} className="size-full text-[length:inherit]" />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
