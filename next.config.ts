import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// Lit une information du dépôt git au moment de la compilation ; vide si git n'est pas disponible.
function git(args: string) {
  try {
    return execSync(`git ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

// Export statique : le dossier out/ se dépose tel quel sur l'hébergement OVH.
// trailingSlash génère e/index.html, servi directement par Apache à l'adresse /e/.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  // Pas de serveur Node en production : les images sont servies telles quelles.
  images: { unoptimized: true },
  // Version affichée dans l'administration, figée à la compilation (donc à la mise en ligne) :
  // numéro = nombre de commits, date = moment de la compilation, « modifiée » = fichiers non commités.
  env: {
    APP_VERSION: git("rev-list --count HEAD"),
    APP_COMMIT: git("rev-parse --short HEAD"),
    APP_BUILT_AT: new Date().toISOString(),
    APP_DIRTY: git("status --porcelain") ? "1" : "",
  },
};

export default nextConfig;
