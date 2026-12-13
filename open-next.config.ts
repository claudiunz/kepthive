import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pages are rendered per request (they depend on the signed-in user), so no
// incremental cache is needed yet.
export default defineCloudflareConfig({});
