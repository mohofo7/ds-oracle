import type { NextConfig } from "next";
import { PREVIEW_CSP } from "./lib/preview-csp";

// Only the linux-x64 build of the ONNX runtime (local embeddings), to stay under the function size limit.
// Listed through the link @huggingface/transformers resolves it by, so the deployment has it at that path.
const ONNX = "./node_modules/.pnpm/@huggingface+transformers@*/node_modules/onnxruntime-node";
const ONNX_LINUX_X64 = [`${ONNX}/package.json`, `${ONNX}/dist/**`, `${ONNX}/bin/napi-v*/linux/x64/**`];
const NOT_NEEDED = ["**/@img/sharp-libvips-linuxmusl-x64/**", "**/@img/sharp-linuxmusl-x64/**"];

const nextConfig: NextConfig = {
  // data/ is read at runtime; the ONNX runtime is loaded by a dynamic import tracing can't follow.
  outputFileTracingIncludes: {
    "/search": ["./data/**", ...ONNX_LINUX_X64],
    "/api/generate": ["./data/**", ...ONNX_LINUX_X64],
  },
  outputFileTracingExcludes: {
    "/search": NOT_NEEDED,
    "/api/generate": NOT_NEEDED,
  },
  // Native ONNX runtime for local embeddings must not be bundled.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  // The preview frame runs in an opaque origin (sandbox without allow-same-origin),
  // so its fetch of esbuild.wasm is cross-origin.
  async headers() {
    return [
      // Code in an imported design can come from anyone. The frame's own CSP can't stop it from navigating the frame
      // away with data in the URL (the viewer's brand kit), so the pages around it do. The frame pages override this below.
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: `frame-src 'self' ${process.env.NEXT_PUBLIC_PREVIEW_URL ?? ""}`.trim() }] },
      { source: "/preview/build/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      ...["frame.html", "frame-mantine.html", "frame-system.html"].map((f) => ({ source: `/preview/${f}`, headers: [{ key: "Content-Security-Policy", value: PREVIEW_CSP }] })),
    ];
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
