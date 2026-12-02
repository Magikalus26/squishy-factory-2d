# Squishy Factory 2D 🫧⚙️🚀

Un jeu complet d’automatisation et de construction d’usines **Satisfactory 2D** fusionné avec les 5 grands mods industriels Minecraft (**Create**, **Create: Aeronautics**, **Mekanism**, **Applied Energistics 2**, **Refined Storage**), sublimé par une direction artistique **« Squishy / ASMR Tactile »** et conçu pour tourner à **60 FPS sur iPhone 16e (Safari WebKit)** et ordinateur.

## Développement & Build
```bash
npm install
npm run dev
npm run build
```

## Déploiement GitHub Pages
Le workflow `.github/workflows/deploy.yml` construit et déploie automatiquement le dossier `dist/` sur GitHub Pages à chaque push sur `main` (avec `base: './'` dans `vite.config.ts`).