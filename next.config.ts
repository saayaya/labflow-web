import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // 呼应讲义 3.5.3：如需手机/局域网其他设备访问开发服务器，可在此取消注释并填入纯主机名或局域网 IP（不带协议与端口）
  // allowedDevOrigins: ["192.168.1.100"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // HTML uses per-route hashes or nonces in src/proxy.ts.
        ],
      },
      {
        source: "/api/v1/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "Vary", value: "Cookie, Authorization" },
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" },
        ],
      },
      {
        source: "/workspace",
        headers: [{ key: "Vary", value: "Cookie" }],
      },
      {
        source: "/docs/:path*",
        headers: [{ key: "Vary", value: "Cookie" }],
      },
    ];
  },
};

export default nextConfig;
