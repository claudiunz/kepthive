import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Addresses from before sections were renamed.
  redirects: async () => [
    {
      source: "/library/inbox/:path*",
      destination: "/nectar/:path*",
      permanent: true,
    },
    {
      source: "/drafts/:path*",
      destination: "/nectar/:path*",
      permanent: true,
    },
    {
      source: "/library/:path*",
      destination: "/honey/:path*",
      permanent: true,
    },
    {
      source: "/:old(categories|topics)/:path*",
      destination: "/cells/:path*",
      permanent: true,
    },
    {
      source: "/admin/:old(categories|topics)",
      destination: "/admin/cells",
      permanent: true,
    },
  ],
  poweredByHeader: false,
  headers: async () => [
    {
      // Another site can't show a page inside its own, to have people press a
      // button such as Allow unknowingly, and files are only what they say.
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
    {
      // Where people let an assistant in: the address holds the app's request.
      source: "/connect/:path*",
      headers: [{ key: "Referrer-Policy", value: "same-origin" }],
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
