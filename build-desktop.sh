#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "  LMNP Studio - Compilation Desktop (macOS / Linux)"
echo "========================================================"

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERREUR] Node.js n'est pas installe. Voir https://nodejs.org/"
  exit 1
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "[ERREUR] Rust / Cargo n'est pas installe. Voir https://rustup.rs/"
  exit 1
fi

echo "[1/4] Installation des dependances npm..."
npm install

if ! npx --no-install tauri --version >/dev/null 2>&1; then
  echo "[2/4] Installation de @tauri-apps/cli..."
  npm install -D @tauri-apps/cli
else
  echo "[2/4] Tauri CLI deja present."
fi

if [ ! -f "src-tauri/icons/128x128.png" ]; then
  if [ -f "app-icon.png" ]; then
    echo "Generation automatique des icones depuis app-icon.png..."
    npx tauri icon app-icon.png
  else
    echo "[ERREUR] Placez un fichier carre 'app-icon.png' (512x512 min) a la racine avant de compiler."
    exit 1
  fi
fi

echo "[3/4] Compilation du frontend (npm run build)..."
npm run build

echo "[4/4] Generation de l'executable Tauri..."
npm run tauri build

echo ""
echo "SUCCES ! Fichiers generes dans : src-tauri/target/release/bundle/"
