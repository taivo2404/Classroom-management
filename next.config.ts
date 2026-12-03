import type { NextConfig } from "next";

const devHost = process.env.CLASSHUB_DEV_HOST;
const devOrigins = devHost ? [devHost] : undefined;

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // Codespaces có thể chuyển tiếp Host nội bộ nhưng giữ Origin của trình duyệt.
      allowedOrigins: devOrigins,
      bodySizeLimit: "51mb",
    },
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
