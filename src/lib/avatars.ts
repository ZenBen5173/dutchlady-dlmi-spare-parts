"use client";
import { useEffect, useState } from "react";
import { forgetImageUrl, signImageUrls } from "./images";
import { supabaseBrowser } from "./supabase/client";

// Uploaded profile photos sit in the private "part-images" bucket under avatars/, so its existing policies apply
// (0006): signed-in users can see them, admins can write them. They never go in the repo, which is public.
const pathOf = (username: string) => `avatars/${username}.jpg`;

/** People we already know have no uploaded photo, so tables don't ask again for every row that scrolls in. */
const none = new Set<string>();
const listeners = new Set<(username: string) => void>();

function changed(username: string, hasPhoto: boolean) {
  forgetImageUrl(pathOf(username));
  if (hasPhoto) none.delete(username);
  else none.add(username);
  listeners.forEach((l) => l(username));
}

/** The uploaded photo's URL, null when there is none, undefined while that is still being looked up. */
export function useAvatarUrl(username?: string | null) {
  const [found, setFound] = useState<{ username: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!username) return;
    let alive = true;
    const load = async () => {
      const path = pathOf(username);
      const url = none.has(username) ? null : ((await signImageUrls([path])).get(path) ?? null);
      if (!url) none.add(username);
      if (alive) setFound({ username, url });
    };
    const onChange = (u: string) => {
      if (u === username) load();
    };
    load();
    listeners.add(onChange);
    return () => {
      alive = false;
      listeners.delete(onChange);
    };
  }, [username]);
  if (!username) return null;
  return found?.username === username ? found.url : undefined;
}

export async function saveAvatar(username: string, photo: Blob) {
  const { error } = await supabaseBrowser()
    .storage.from("part-images")
    .upload(pathOf(username), photo, { contentType: "image/jpeg", upsert: true });
  if (error) throw error;
  changed(username, true);
}

export async function removeAvatar(username: string) {
  const { error } = await supabaseBrowser().storage.from("part-images").remove([pathOf(username)]);
  if (error) throw error;
  changed(username, false);
}
