"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDemo } from "@/lib/demo/flag";

let client: SupabaseClient | null = null;

export function supabaseBrowser(): SupabaseClient {
  if (!client) {
    const demo = isDemo();
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      demo ? { global: { fetch: demoGate } } : undefined,
    );
    if (demo) listenToDemo(client);
  }
  return client;
}

/**
 * While demo mode is on, every request goes through here. Database requests are answered in this tab, photos can be
 * looked at but not changed, and sign-in works as always.
 */
const demoGate: typeof fetch = async (input, init = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const backend = () => import("@/lib/demo/backend");
  if (url.pathname.startsWith("/rest/")) return (await backend()).demoFetch(fetch, url, init);
  if (url.pathname.startsWith("/storage/") && (init.method ?? "GET") !== "GET" && !/\/object\/(sign|list)/.test(url.pathname)) {
    const message = (await backend()).REAL_ONLY_MSG;
    return new Response(JSON.stringify({ statusCode: "400", error: message, message }), { status: 400, headers: { "content-type": "application/json" } });
  }
  return fetch(input, init);
};

/** Live updates come from the demo's own changes, not from the real database. */
function listenToDemo(sb: SupabaseClient) {
  type Channel = ReturnType<SupabaseClient["channel"]>;
  const ready = import("@/lib/demo/backend");
  sb.channel = () => {
    const calls: Parameters<ReturnType<Awaited<typeof ready>["demoChannel"]>["on"]>[] = [];
    let stop: (() => void) | null = null;
    let closed = false;
    const channel = {
      on(...args: (typeof calls)[number]) {
        calls.push(args);
        return channel;
      },
      subscribe() {
        ready.then(({ demoChannel }) => {
          if (closed) return;
          const c = demoChannel();
          calls.forEach((a) => c.on(...a));
          c.subscribe();
          stop = c.unsubscribe;
        });
        return channel;
      },
      async unsubscribe() {
        closed = true;
        stop?.();
        return "ok" as const;
      },
    };
    return channel as unknown as Channel;
  };
  sb.removeChannel = async (channel) => channel.unsubscribe();
}
