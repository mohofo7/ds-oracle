import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native ONNX runtime for local embeddings must not be bundled.
  outputFileTracingIncludes: { "/search": ["./data/**"], "/api/generate": ["./data/**"] },
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  cacheComponents: true,
  partialPrefetching: true,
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
