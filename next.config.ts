import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false, // keine Versionsangabe nach außen (docs/ARCHITEKTUR.md, Abschnitt 10)
};

export default config;
