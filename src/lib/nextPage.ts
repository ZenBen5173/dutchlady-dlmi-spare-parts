/** The page to open after signing in, from the address. Only a page of this app: anything else goes to the home page. */
export function nextPage(wanted: string | null) {
  if (!wanted?.startsWith("/")) return "/";
  try {
    const here = "http://app.invalid";
    const url = new URL(wanted, here);
    const page = url.pathname + url.search + url.hash;
    return url.origin === here && !page.startsWith("//") && !url.pathname.startsWith("/login") ? page : "/";
  } catch {
    return "/";
  }
}
