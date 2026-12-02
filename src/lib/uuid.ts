// A random UUID (version 4), wherever the site runs. crypto.randomUUID only
// exists on secure pages (https, or http://localhost) and in newer browsers:
// opened from the dev server's network address (http://192.168.x.x:8080,
// e.g. on a phone) or an older browser, "Place order" failed with
// "crypto.randomUUID is not a function" (client, 2 Dec 2026).
// crypto.getRandomValues works on every page.
export function uuid(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === "function") {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
