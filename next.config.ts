import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Serve optimised images as WebP (AVIF first where the browser supports it)
    formats: ["image/avif", "image/webp"],
    // Card images will be served from Supabase Storage (signed URLs)
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/**",
      },
    ],
  },
  // sharp is a native module: keep it out of the server bundle
  serverExternalPackages: ["sharp"],
};

export default nextConfig;
