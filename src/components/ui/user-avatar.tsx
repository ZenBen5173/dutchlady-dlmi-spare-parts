"use client";
import { useState } from "react";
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
 * A person's photo from /avatars/<username>.jpg, falling back to their initials
 * if there is no file for them (so it works with or without the photos present).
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
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size };

  if (username && !failed) {
    return (
      // a static file in /public, with an initials fallback on error — next/image adds no value here
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/avatars/${username}.jpg`}
        alt={name}
        width={size}
        height={size}
        onError={() => setFailed(true)}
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
