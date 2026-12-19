# Activer les mises à jour automatiques via GitHub Releases

LMNP Studio intègre le plugin officiel **Tauri Updater v2** ainsi qu’une détection de secours via l’API publique **GitHub Releases**. Aucune mise à jour n’est téléchargée ni installée sans **validation explicite de l’utilisateur**.

## 1. Renseigner votre dépôt GitHub

1. Remplacez `VOTRE_COMPTE/lmnp-studio` dans **`src-tauri/tauri.conf.json`** (`plugins.updater.endpoints`) par votre vrai dépôt :
   ```json
   "endpoints": [
     "https://github.com/MON-COMPTE/mon-depot/releases/latest/download/latest.json"
   ]
   ```
2. (Optionnel) Vous pouvez aussi renseigner ce dépôt directement dans l’application : **Outils → Sauvegardes & Exports → Mises à jour de l’application (GitHub)**.

## 2. Générer la paire de clés de signature (1 seule fois)

Tauri v2 vérifie cryptographiquement chaque mise à jour avant de l’installer dans le `.exe`.

```bash
npx tauri signer generate -w ~/.tauri/lmnp-studio.key
```

- **Clé publique** (`lmnp-studio.key.pub`) : copiez son contenu dans `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
- **Clé privée** (`lmnp-studio.key`) : ne la committez **jamais** sur GitHub. Ajoutez-la dans les secrets du dépôt (**Settings → Secrets and variables → Actions**) :
  - `TAURI_SIGNING_PRIVATE_KEY` : contenu exact de `lmnp-studio.key`
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` : mot de passe choisi lors de la génération (ou vide)

## 3. Publier une nouvelle version

1. Incrémentez `"version"` de façon identique dans :
   - `package.json`
   - `src-tauri/tauri.conf.json`
   - `src-tauri/Cargo.toml`
2. Committez puis poussez un tag Git correspondant :
   ```bash
   git add .
   git commit -m "Release v1.1.0"
   git tag v1.1.0
   git push origin main --tags
   ```
3. Le workflow `.github/workflows/release.yml` compile automatiquement les exécutables signés, génère `latest.json` et publie la **GitHub Release**.
4. Au démarrage suivant (ou via **Vérifier maintenant**), le `.exe` installé détecte `v1.1.0`, affiche les notes de version et ne télécharge/installe la mise à jour **qu’après votre clic sur « Télécharger et installer »**.
