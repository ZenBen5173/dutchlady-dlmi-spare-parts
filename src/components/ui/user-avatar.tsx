"use client";
import { useState } from "react";
import { useAvatarUrl } from "@/lib/avatars";
import { cn } from "@/lib/utils";

export function userInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/**
 * A person's uploaded photo, else the demo photo in /avatars/<username>.jpg, else their initials.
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
  // the pictures that would not load, so a failed one falls through to the next choice
  const [failed, setFailed] = useState<string[]>([]);
  const box = { width: size, height: size };

  // still looking: a blank circle, so the demo photo or initials don't flash up before the real photo
  if (uploaded === undefined) {
    return <span className={cn("shrink-0 rounded-full bg-brand-50", className)} style={box} role="img" aria-label={name} />;
  }
  const src = [uploaded, username && `/avatars/${username}.jpg`].find((s) => s && !failed.includes(s));
  if (src) {
    return (
      // a small signed or static file, with a fallback on error — next/image adds no value here
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        onError={() => setFailed((f) => [...f, src])}
        className={cn("shrink-0 rounded-full bg-brand-50 object-cover", className)}
        style={box}
      />
    );
  }
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-700", className)}
      style={{ ...box, fontSize: Math.round(size * 0.4) }}
      aria-hidden
    >
      {userInitials(name)}
    </span>
  );
}
