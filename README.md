# KimAI AutoComplete

Application de bureau (Tauri 2 + React + TypeScript, macOS et Windows) qui pré-remplit les heures
hebdomadaires dans [Kimai](https://www.kimai.org/) à partir de trois sources, en lecture seule :

- **Kimai** : ce qui est déjà saisi, le référentiel projets / activités ;
- **Google Agenda** (adresse iCal secrète) : les réunions, triées par règles ;
- **GitHub** (token en lecture seule) : commits, PR, reviews et commentaires, rattachés à un projet via
  le champ « Project » d'un board GitHub Projects, pour répartir le temps restant de chaque jour.

Rien n'est envoyé à Kimai sans confirmation explicite : le Récapitulatif montre ce qui sera créé
(une entrée par jour + projet + activité) avant l'envoi.

## Pages

- **Récapitulatif** : la semaine jour par jour (Kimai / renseigné / à définir), choix des jours à envoyer,
  envoi vers Kimai.
- **GitHub** : rapport de la semaine et correspondances projets GitHub → projets Kimai.
- **Agenda** : réunions de la semaine et règles de tri.
- **Patterns** : créneaux récurrents.
- **Paramètres** : connexions (Kimai, GitHub, Agenda), semaine de travail, absences, projet par défaut,
  apparence.

Les réglages et les tokens sont stockés localement sur l'appareil (store de l'application).

## Développement

Prérequis : Node.js 20+, Rust (https://rustup.rs) et les
[prérequis Tauri](https://tauri.app/start/prerequisites/) de ton OS.

```bash
npm install
npm run tauri dev
```

```bash
npm test            # tests unitaires (vitest)
npm run typecheck   # vérification TypeScript
npm run tauri build # application packagée
```

## Publication

Voir [RELEASING.md](RELEASING.md) : release automatique à chaque push sur `main` (GitHub Actions) et
mise à jour intégrée.
