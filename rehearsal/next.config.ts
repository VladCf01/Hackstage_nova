import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // db/index.ts reads schema.sql from disk at runtime; the file tracer cannot see that, so ship it with every route.
  outputFileTracingIncludes: {
    "/*": ["./src/db/schema.sql"],
  },
  // The tracer also follows path.join(process.cwd(), ".pglite") and would ship the local dev database.
  outputFileTracingExcludes: {
    "/*": ["./.pglite/**/*"],
  },
  // The dev badge sits bottom-left by default, on top of the fan app's first tab.
  devIndicators: false,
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
