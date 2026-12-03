import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/** public/logo.svg ya da public/logo.png varsa arayüz onu kullanır (BrandMark) */
const logo = ["logo.svg", "logo.png"].find((f) => existsSync(path.join(__dirname, "public", f)));

const config: NextConfig = {
  env: { NEXT_PUBLIC_LOGO_SRC: logo ? `/${logo}` : "" },
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: ["@dowser/shared", "@dowser/db"],
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
};

export default config;
