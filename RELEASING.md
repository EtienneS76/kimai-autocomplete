# Publier une version

## Principe

- **CI (`.github/workflows/ci.yml`)** : sur chaque pull request, typecheck, tests vitest et `cargo check`.
- **Release (`.github/workflows/release.yml`)** : à chaque push sur `main` (ou `master`), une release GitHub
  est publiée avec :
  - macOS : `.dmg` Apple Silicon (aarch64) et Intel (x64) ;
  - Windows : installateur `.exe` (NSIS) et `.msi` ;
  - les artefacts de mise à jour signés et `latest.json` (utilisés par la mise à jour intégrée).

### Numéro de version

La version affichée a **deux chiffres : `v0.N`** (v0.1, v0.2… v0.12). `0` vient de `package.json` et **N est
le numéro d'exécution du workflow** (`GITHUB_RUN_NUMBER`) : chaque push produit une version nouvelle et
croissante, sans commit de « bump », donc sans boucle de CI. Le premier run donne **v0.1**.

Tauri, Cargo et l'updater exigent du semver à trois composantes : en interne la version est `0.N.0`
(écrite dans `package.json`, `Cargo.toml` et `tauri.conf.json` **dans le runner seulement**, et dans
`latest.json`). L'appli n'affiche que la forme courte (`formatVersion`). Le tag et le titre de release sont
`v0.N` ; l'endpoint `releases/latest/download/latest.json` ne dépend pas du nom du tag.

Dans le dépôt, la version est `0.0.0` : un build local s'affiche « v0.0 » et toute release (v0.1 et
suivantes) est donc vue comme plus récente. Relancer un run réutilise la même version. Pour passer en
`v1.N`, mets `1.0.0` dans `package.json` (N repart du numéro de run courant, toujours croissant).

## Secrets à créer dans GitHub (Settings → Secrets and variables → Actions)

| Secret | Contenu |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | le **contenu** du fichier de clé privée de l'updater (voir ci-dessous) |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | son mot de passe (obligatoire et non vide : GitHub refuse un secret vide, et un espace ne correspond pas à une clé sans mot de passe) |

`GITHUB_TOKEN` est fourni automatiquement (le workflow a la permission `contents: write`).

## Clé de signature de la mise à jour

Une paire a été générée localement, **hors du dépôt** :

- clé privée : `~/.tauri/kimai-autocomplete.key` (jamais dans le dépôt, jamais affichée, jamais commitée),
  chiffrée par un mot de passe aléatoire stocké dans `~/.tauri/kimai-autocomplete.key.password` (droits 600) ;
- clé publique : `~/.tauri/kimai-autocomplete.key.pub`, recopiée dans `src-tauri/tauri.conf.json`
  (`plugins.updater.pubkey`).

Pour remplir les secrets sans afficher les valeurs, copie-les dans le presse-papiers puis colle-les dans
GitHub :

```bash
pbcopy < ~/.tauri/kimai-autocomplete.key            # → TAURI_SIGNING_PRIVATE_KEY
```

```bash
pbcopy < ~/.tauri/kimai-autocomplete.key.password   # → TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

Garde ces deux fichiers en lieu sûr : sans eux, plus aucune mise à jour ne pourra être signée pour les
applis déjà installées.

Pour régénérer une paire (ce qui invalide la mise à jour des installations existantes) :

```bash
npx tauri signer generate -w ~/.tauri/kimai-autocomplete.key -p "<mot de passe fort>" --force
```

puis remplace `pubkey` dans `tauri.conf.json` par le contenu du nouveau `.key.pub`. Les fichiers `*.key`
sont ignorés par git.

## Mise à jour intégrée

L'appli vérifie au démarrage puis toutes les 6 h
`https://github.com/EtienneS76/kimai-autocomplete/releases/latest/download/latest.json`
(dépôt défini dans `src/lib/updates.ts` et `tauri.conf.json`). Si une version plus récente existe, un
bouton « Mettre à jour · v0.N » apparaît au-dessus de « Réglages ». La signature est vérifiée par le
plugin avant installation.

> **Dépôt privé :** l'updater télécharge `latest.json` et les installateurs **sans authentification**.
> Avec un dépôt privé, ces URLs renvoient 404 et le bouton n'apparaîtra jamais. Options : rendre le dépôt
> public, publier les releases dans un dépôt public séparé (et y pointer l'endpoint), ou servir
> `latest.json` / les installateurs via un endpoint authentifié (proxy).

## Builds non signés

Les installateurs ne sont **ni signés/notarisés Apple, ni signés Windows** :

- **macOS** : au premier lancement, Gatekeeper bloque l'app. Clic droit → Ouvrir → Ouvrir, ou
  Réglages Système → Confidentialité et sécurité → « Ouvrir quand même ». En dernier recours :
  `xattr -dr com.apple.quarantine "/Applications/KimAI AutoComplete.app"`.
- **Windows** : SmartScreen affiche « Windows a protégé votre ordinateur » → Informations complémentaires
  → Exécuter quand même.

Pour signer plus tard : compte Apple Developer (certificat « Developer ID Application ») avec les secrets
`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`,
`APPLE_TEAM_ID` passés à `tauri-action` (notarisation automatique) ; pour Windows, un certificat de
signature de code configuré dans `bundle.windows` (voir la documentation Tauri « Distribute → Sign »).
