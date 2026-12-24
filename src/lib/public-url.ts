import { lookup } from "node:dns";
import type { LookupFunction } from "node:net";

/**
 * A web address that's safe to request, or an error: only http(s), and none
 * that's plainly private. Outside Workers, connect with lookupPublic too. The
 * code scanner trusts what this returns (see .github/codeql/extensions).
 */
export function publicUrl(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Not a web link");
  }
  const host = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (
    host === "localhost" ||
    /\.(localhost|local|internal|home|lan)$/.test(host) ||
    isPrivateAddress(host)
  ) {
    throw new Error("Not a public address");
  }
  return url;
}

/**
 * Looks a name up for a connection, and refuses private addresses. Checking
 * before connecting isn't enough: the name could point elsewhere the next time
 * it's looked up.
 */
export const lookupPublic: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error, []);
    if (addresses.some((a) => isPrivateAddress(a.address)))
      return done(new Error("Not a public address"), []);
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });

function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  const v6 = ip.includes(":") ? ipv6Groups(ip) : null;
  if (v6) return isPrivateV6(v6);

  const v4 = ip.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && Number(v4[3]) === 0) || // protocol assignments
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224 // multicast and reserved
    );
  }
  // Not an address we understand: refuse rather than guess.
  return ip.includes(":");
}

/**
 * IPv6 can carry an IPv4 address, and URLs write it in hex: the browser and
 * Node turn [::ffff:169.254.169.254] into [::ffff:a9fe:a9fe]. Check the IPv4
 * inside, whichever way it's written.
 */
function isPrivateV6(g: number[]): boolean {
  const v4 = (hi: number, lo: number) =>
    isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  const zero = (from: number, to: number) =>
    g.slice(from, to).every((n) => n === 0);

  if (zero(0, 5) && (g[5] === 0 || g[5] === 0xffff)) return v4(g[6], g[7]); // ::a.b.c.d, ::ffff:a.b.c.d, ::, ::1
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4(g[6], g[7]); // NAT64
  if (g[0] === 0x2002) return v4(g[1], g[2]); // 6to4
  return (
    (g[0] & 0xfe00) === 0xfc00 || // unique local
    (g[0] & 0xff80) === 0xfe80 || // link-local and old site-local
    (g[0] & 0xff00) === 0xff00 // multicast
  );
}

/** The eight 16-bit groups of an IPv6 address, or null if it isn't one. */
function ipv6Groups(ip: string): number[] | null {
  let text = ip.replace(/%.*$/, ""); // zone, e.g. fe80::1%eth0
  const dotted = text.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number);
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...head, ...Array(missing).fill("0"), ...tail];
  if (!parts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => Number.parseInt(p, 16));
}
