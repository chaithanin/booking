import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // สร้างเซิร์ฟเวอร์แบบ standalone สำหรับ Docker / Cloud Run (ดู Dockerfile)
  output: "standalone",
};

export default nextConfig;
