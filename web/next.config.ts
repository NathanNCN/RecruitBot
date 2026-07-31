import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import path from "path";

// Monorepo: secrets live in repo-root `.env`, not `web/.env`
loadEnvConfig(path.join(__dirname, ".."));

const nextConfig: NextConfig = {
  output: "standalone",
};

export default nextConfig;
