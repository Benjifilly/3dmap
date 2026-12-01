# PS5 Radar IDF 80km

**Démo en ligne (GitHub Pages) :** https://benjifilly.github.io/3dmap/

Application web locale avec **carte 3D interactive (MapLibre GL JS)** recensant les grands magasins susceptibles de vendre une PlayStation 5 dans un **rayon de 80 km autour de Paris**, avec filtrage strict des **numéros de téléphone non surtaxés** et **suivi complet des appels** persisté dans `localStorage`.

---

## Fonctionnalités

- **Carte 3D interactive (dark mode minimaliste)** : inclinaison 3D par défaut (`pitch: 50°`), extrusion 3D des bâtiments au zoom, cercles radar concentriques (`20 km`, `40 km`, `80 km`), bascule rapide `2D / 3D`, recentrage et animations `flyTo`.
- **Enseignes couvertes (données OpenStreetMap Overpass)** :
  - **Prioritaires :** E.Leclerc (Hypermarchés + Espaces Culturels E.Leclerc), Auchan (Hypermarchés), Carrefour (Hypermarchés + Carrefour Market majeurs).
  - **Spécialisées :** Cultura, Boulanger, Darty, Fnac, Micromania.
  - Exclusions automatiques des petits formats de proximité (City, Express, Contact, Bio, MyAuchan, Piéton, Drive seul, stations-service, parapharmacies, Darty Cuisine, etc.) et déduplication `< 80 m`.
- **Zéro numéro surtaxé :** seuls les numéros gratuits / non surtaxés (`01–05`, `06–07`, `09`, `0800–0805`) sont affichés comme appelables. Les `0806–0809`, `081x`, `082x`, `089x` et numéros courts à 4 chiffres sont automatiquement masqués avec recherche Google ciblée (*« Chercher le n° »*) et saisie manuelle persistée.
- **Mode Chasse Rapide (« Appel suivant ») :** sélectionne le magasin le plus proche non encore appelé disposant d'un numéro gratuit, lance le `flyTo` 3D et ouvre sa fiche.
- **Vérification en ligne (sans scraping) :** bouton *« Vérifier le stock en ligne »* dans chaque fiche qui copie automatiquement le code postal (ou la ville), ouvre le catalogue PS5 officiel de l'enseigne dans un nouvel onglet et enregistre un horodatage discret *« Vérifié en ligne à HH:MM »* indépendant des appels.
- **Suivi d'appels & persistance :** 4 statuts (`À appeler`, `Pas de stock` grisé et masquable globalement, `Livraison / Rappel` en ambre, `PS5 trouvée` en vert émeraude discret), notes auto-sauvegardées, point de départ configurable (`api-adresse.data.gouv.fr`), export/import JSON et réinitialisation.

---

## Prérequis (Windows)

- **Node.js 20+** (recommandé : Node.js 22 LTS)
- **PowerShell** (terminal Windows)

---

## Commandes PowerShell

### 1. Installer les dépendances

```powershell
npm install
```

### 2. Rafraîchir le cache local des magasins (`public/data/stores.json`)

Interroge l'API publique **OpenStreetMap Overpass** (avec bascule automatique entre miroirs publics) et enrichit les villes/codes postaux manquants via la Base Adresse Nationale :

```powershell
npm run fetch-stores
```

> Vous pouvez optionnellement forcer un miroir Overpass spécifique dans PowerShell :
> ```powershell
> $env:OVERPASS_URL = "https://overpass-api.de/api/interpreter"; npm run fetch-stores
> ```

### 3. Lancer l'application en local

```powershell
npm run dev
```

Ouvrez ensuite l'URL affichée dans PowerShell (par défaut `http://localhost:5173`).

### 4. Vérifier la compilation TypeScript & le build de production

```powershell
npm run build
```

---

## Structure du projet

```text
scripts/
  fetch-stores.mjs        # Collecte Overpass API, filtrage, déduplication < 80m, export stores.json
public/data/
  stores.json             # Cache local des magasins (généré par npm run fetch-stores)
src/
  types/store.ts          # Types TypeScript stricts & palettes enseignes
  utils/phone.ts          # Normalisation & filtrage strict gratuit vs surtaxé
  utils/geo.ts            # Distance Haversine & cercles GeoJSON géodésiques (20/40/80 km)
  hooks/useStoreTracker.ts # Persistance localStorage, stats, import/export JSON
  components/
    Map3D.tsx             # Carte MapLibre GL JS 3D, bâtiments extrudés, marqueurs intelligents
    Sidebar.tsx           # Panneau repliable, compteurs, filtres, liste & bouton « Appel suivant »
    OriginPicker.tsx      # Point de départ configurable (api-adresse.data.gouv.fr)
    StoreDetailCard.tsx   # Fiche magasin, téléphone, vérification en ligne, statuts & notes
```
