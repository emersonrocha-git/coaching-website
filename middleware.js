// Private mode: the public sees only the "Coming soon" page. The owner opens the
// site once with ?access=<SITE_ACCESS_KEY> to get a cookie that shows the real site
// on that browser for a year (?access=off removes it).
// A second key, SITE_ACCESS_KEY_COACH, gives a coach their own link; deleting it (and redeploying) locks
// only that coach out. To go public, delete SITE_ACCESS_KEY in Vercel (or this file) and redeploy.
export const config = {
  matcher: ["/((?!coming-soon|logo/|icons/|robots\\.txt|favicon|api/stripe-webhook).*)"],
};

const COOKIE = "erp_access";
const OPEN = /^\/(login|client|coach|support)(\/|$)|^\/app\/|^\/(manifest\.webmanifest|sw\.js)$|^\/api\/(config|reset-request|changelog|billing-portal|member-upgrade|rig-checkout|deposit-checkout|app-decline|my-routine|program|support|mfa-reset|health-sync)$/;

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("erp:" + s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The site is public. To go back to "Coming soon", set PRIVATE to true and redeploy (the keys are still in Vercel).
const PRIVATE = false;

export default async function middleware(request) {
  const key = PRIVATE ? (process.env.SITE_ACCESS_KEY || "").trim() : "";
  if (!key) return new Response(null, { headers: { "x-middleware-next": "1" } }); // no key set: site is public
  const url = new URL(request.url);
  // the owner's key and the coach's key each unlock the site with their own cookie value
  const keys = [key, (process.env.SITE_ACCESS_KEY_COACH || "").trim()].filter((k) => k.length >= 12);
  const tokens = await Promise.all(keys.map(sha));

  const asked = url.searchParams.get("access");
  if (asked !== null) {
    url.searchParams.delete("access");
    const i = keys.indexOf(asked), ok = i >= 0, token = ok ? tokens[i] : "";
    const age = ok ? 31536000 : 0;
    const h = new Headers({ Location: url.pathname + url.search, "Cache-Control": "no-store" });
    h.append("Set-Cookie", `${COOKIE}=${ok ? token : ""}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`);
    // Readable by the page, only to show the owner the "Private preview" bar.
    h.append("Set-Cookie", `erp_preview=${ok ? "1" : ""}; Path=/; Max-Age=${age}; Secure; SameSite=Lax`);
    return new Response(null, { status: 302, headers: h });
  }

  // Accounts work in private mode too: log in, password reset links (opened from any email app or browser)
  // and the member and coach portals, which need a login of their own. Everything else stays "Coming soon".
  if (OPEN.test(url.pathname)) return new Response(null, { headers: { "x-middleware-next": "1" } });

  const cookies = (request.headers.get("cookie") || "").split(/;\s*/);
  if (tokens.some((t) => cookies.includes(`${COOKIE}=${t}`))) {
    // Unlocked before the preview bar existed: add its cookie once, on a page load.
    if (!cookies.includes("erp_preview=1") && request.method === "GET" && (request.headers.get("accept") || "").includes("text/html")) {
      return new Response(null, { status: 302, headers: { Location: url.pathname + url.search, "Set-Cookie": "erp_preview=1; Path=/; Max-Age=31536000; Secure; SameSite=Lax", "Cache-Control": "no-store" } });
    }
    return new Response(null, { headers: { "x-middleware-next": "1" } });
  }

  if (url.pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "Coming soon." }), { status: 403, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  // Any other page sends the public to the homepage, so search engines drop the old pages.
  if (url.pathname !== "/") return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
  return new Response(null, { headers: { "x-middleware-rewrite": new URL("/coming-soon", url).toString(), "Cache-Control": "no-store" } });
}
