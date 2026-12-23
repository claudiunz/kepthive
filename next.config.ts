import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Drafts was the Inbox, inside the library.
  redirects: async () => [
    {
      source: "/library/inbox/:path*",
      destination: "/drafts/:path*",
      permanent: true,
    },
  ],
  // Off until OpenNext supports Cache Components on Cloudflare Workers:
  // https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
  // Pages depend on the signed-in user, so they render per request either way.
  cacheComponents: false,
  experimental: {
    // Room for a 5 MB screenshot (MAX_IMAGE_BYTES) and the rest of the form.
    serverActions: { bodySizeLimit: "6mb" },
  },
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
