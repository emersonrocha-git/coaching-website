// Private mode: the public sees only the "Coming soon" page. The owner opens the
// site once with ?access=<SITE_ACCESS_KEY> to get a cookie that shows the real site
// on that browser for a year (?access=off removes it).
// To go public, delete the SITE_ACCESS_KEY env var in Vercel (or this file) and redeploy.
export const config = {
  matcher: ["/((?!coming-soon|logo/|icons/|robots\\.txt|favicon).*)"],
};

const COOKIE = "erp_access";

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("erp:" + s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export default async function middleware(request) {
  const key = (process.env.SITE_ACCESS_KEY || "").trim();
  if (!key) return new Response(null, { headers: { "x-middleware-next": "1" } }); // no key set: site is public
  const url = new URL(request.url);
  const token = await sha(key);

  const asked = url.searchParams.get("access");
  if (asked !== null) {
    url.searchParams.delete("access");
    const ok = asked === key;
    const cookie = ok
      ? `${COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`
      : `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
    return new Response(null, { status: 302, headers: { Location: url.pathname + url.search, "Set-Cookie": cookie, "Cache-Control": "no-store" } });
  }

  const has = (request.headers.get("cookie") || "").split(/;\s*/).some((c) => c === `${COOKIE}=${token}`);
  if (has) return new Response(null, { headers: { "x-middleware-next": "1" } });

  if (url.pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "Coming soon." }), { status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  // Any other page sends the public to the homepage, so search engines drop the old pages.
  if (url.pathname !== "/") return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
  return new Response(null, { headers: { "x-middleware-rewrite": new URL("/coming-soon", url).toString(), "Cache-Control": "no-store" } });
}
