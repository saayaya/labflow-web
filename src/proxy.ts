import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest, NextResponse } from "next/server";

const cache = new Map<string, string>();

// Static pages are immutable for the lifetime of the production build.
// Authorize only the script bodies Next emitted at build time.
function staticScripts(file: "index" | "login" | "_not-found") {
  const cached = cache.get(file);
  if (cached) return cached;
  const path = join(process.cwd(), ".next/server/app", `${file}.html`);
  const html = readFileSync(path, "utf8");
  const hashes = new Set<string>();
  for (const [, script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (script) hashes.add(`'sha256-${createHash("sha256").update(script).digest("base64")}'`);
  }
  const list = [...hashes].join(" ");
  cache.set(file, list);
  return list;
}

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const file = path === "/" ? "index" : path === "/login" ? "login" : null;
  const dev = process.env.NODE_ENV !== "production";
  const script = dev ? "'unsafe-inline' 'unsafe-eval'"
    : file ? staticScripts(file) : `'nonce-${randomBytes(18).toString("base64")}'`;
  const csp = [
    "default-src 'self'", "base-uri 'self'", "form-action 'self'",
    "frame-ancestors 'none'", "object-src 'none'", "img-src 'self' https: data:",
    "style-src 'self' 'unsafe-inline'", `script-src 'self' ${script}`,
    "script-src-attr 'none'",
  ].join("; ");
  const headers = new Headers(req.headers);
  // Dynamic rendering reads the nonce from its trusted request header.
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = { matcher: ["/((?!api/|_next/|favicon.ico).*)"] };
