import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/search": ["./data/**"], "/api/generate": ["./data/**"] },
  // Native ONNX runtime for local embeddings must not be bundled.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  // The preview frame runs in an opaque origin (sandbox without allow-same-origin),
  // so its fetch of esbuild.wasm is cross-origin.
  async headers() {
    return [{ source: "/preview/build/:file", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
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
