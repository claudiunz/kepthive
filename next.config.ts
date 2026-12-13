import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Off until OpenNext supports Cache Components on Cloudflare Workers:
  // https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
  // Pages depend on the signed-in user, so they render per request either way.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
