import { createHmac } from "node:crypto";

/** What an authenticator app shows for a key now, or some minutes from now. */
export function appCode(secret: string, minutes = 0) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(
    BigInt(Math.floor((Date.now() + minutes * 60_000) / 30_000)),
  );
  const hash = createHmac("sha1", key).update(counter).digest();
  const start = hash[hash.length - 1] & 15;
  const number = (hash.readUInt32BE(start) & 0x7fffffff) % 1_000_000;
  return String(number).padStart(6, "0");
}
