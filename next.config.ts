import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Addresses from before sections were renamed.
  redirects: async () => [
    {
      source: "/library/inbox/:path*",
      destination: "/drafts/:path*",
      permanent: true,
    },
    {
      source: "/categories/:path*",
      destination: "/topics/:path*",
      permanent: true,
    },
    {
      source: "/admin/categories",
      destination: "/admin/topics",
      permanent: true,
    },
  ],
  headers: async () => [
    {
      // Where people let an assistant into their library: another site can't
      // show it inside its own page, to have them press Allow unknowingly.
      source: "/connect/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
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
