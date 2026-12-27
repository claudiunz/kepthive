import { buffer } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { Client } from "pg";
import { dump } from "./dump";

// Backs up the database every night. It's a worker of its own, without a web
// address, so the app, which is on the internet, can't reach the backups.
// Setting it up and restoring: see Backups in the README.

type Env = {
  HYPERDRIVE: { connectionString: string };
  BACKUPS: { put: (key: string, value: Uint8Array) => Promise<unknown> };
};

const worker = {
  async scheduled({ scheduledTime }: { scheduledTime: number }, env: Env) {
    const client = new Client({
      connectionString: env.HYPERDRIVE.connectionString,
    });
    await client.connect();
    try {
      const file = await pipeline(dump(client), createGzip(), buffer);
      const day = new Date(scheduledTime).toISOString().slice(0, 10);
      await env.BACKUPS.put(`${day}.sql.gz`, file);
      console.log(`Backed up the database: ${file.length} bytes.`);
    } finally {
      await client.end();
    }
  },
};

export default worker;
