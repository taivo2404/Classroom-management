import type { NextConfig } from "next";
import { getCodespaceUrl } from "./tools/codespace-url.mjs";

const devHost = getCodespaceUrl()?.host;
const devOrigins = devHost ? [devHost] : undefined;

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    ...(process.env.CODESPACES === "true" && { turbopackFileSystemCacheForDev: false }),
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
