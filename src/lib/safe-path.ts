/** A same-site path to redirect to; anything that could leave this origin becomes "/". */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/")) return "/";
  const base = "http://localhost";
  const url = new URL(next, base);
  if (url.origin !== base || url.pathname.startsWith("//")) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}
