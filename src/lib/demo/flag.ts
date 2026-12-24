/** Set while demo mode is on. A session cookie, so closing the browser always goes back to real data. */
export const DEMO_COOKIE = "dlmi-demo";

let on: boolean | undefined;

/**
 * Whether this tab shows demo data. Read once per page load, so one tab never mixes real and sample data
 * even if another tab flips the switch.
 */
export function isDemo() {
  if (typeof document === "undefined") return false;
  return (on ??= document.cookie.split("; ").includes(`${DEMO_COOKIE}=1`));
}

const write = (next: boolean) => {
  document.cookie = `${DEMO_COOKIE}=${next ? "1; path=/" : "; path=/; max-age=0"}; samesite=lax`;
};

/** Leaves demo mode without loading the page again (sign-in page and sign-out). */
export const forgetDemo = () => write(false);

/** Turns demo mode on or off and loads the page again, so nothing from the other mode stays on screen. */
export function switchDemo(next: boolean) {
  write(next);
  // an order or count opened by its number may not exist on the other side
  const { pathname, search } = window.location;
  const list = pathname.match(/^(\/purchasing\/orders|\/count)\/\d+/)?.[1];
  if (list) window.location.assign(list);
  else window.location.assign(pathname + search);
}

/** A file saved in demo mode says so in its name. */
export const demoName = (filename: string) => (isDemo() ? `DEMO-${filename}` : filename);
