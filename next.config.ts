import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Allow the sandbox preview proxy domains to load /_next/* assets during dev.
  // Without this, Next 16 rejects cross-origin dev requests from preview-*.space-z.ai
  // and assets/HMR fail (502s seen in the browser).
  allowedDevOrigins: ["*.space-z.ai"],
  // Native NAPI-RS module (like sharp, but not in Next's default external list):
  // its platform-specific bindings are resolved at runtime, not bundling time.
  serverExternalPackages: ["@xberg-io/xberg"],
  // Standalone output must carry files that static tracing cannot resolve:
  // the generated Prisma client + query engine (computed require path),
  // sharp's platform binaries (optionalDependencies selected at install
  // time) and xberg's NAPI-RS engine — its .node binding dlopens shared
  // libraries (libheif, libonnxruntime, ...) that sit NEXT TO the binding
  // and are invisible to static analysis, so "Cannot find native binding"
  // appeared at runtime in the standalone build.
  outputFileTracingIncludes: {
    "/api/**": [
      "./node_modules/.prisma/**/*",
      "./node_modules/@img/**/*",
      "./node_modules/@xberg-io/xberg-linux-x64-gnu/**/*",
      "./node_modules/@xberg-io/xberg-linux-x64-musl/**/*",
    ],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
