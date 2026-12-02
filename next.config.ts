import type { NextConfig } from "next";

// Every admin page reads live, per-request data behind authentication,
// so Cache Components are intentionally not enabled.
// Supabase Storage images are shown with plain <img> (signed URLs), so no images config is needed.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Residents CSV import goes through a Server Action (file + form overhead).
    serverActions: { bodySizeLimit: "6mb" },
    // Keep pages in the browser for 5 minutes, so switching between them never reloads.
    // Saving anything (approve, edit, delete…) clears this right away; the Refresh button does too.
    staleTimes: { dynamic: 300, static: 300 },
  },
  turbopack: {
    rules: {
      "*.css": {
        // Loaders run last to first: Tailwind, then unwrap @layer for old browsers (css-legacy-loader.cjs).
        loaders: ["./css-legacy-loader.cjs", "@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The admin home is Overview: "/" goes straight there (before the proxy or any page runs).
  async redirects() {
    return [{ source: "/", destination: "/overview", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
