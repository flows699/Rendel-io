# Rendel.io

Kétoldalú, valós idejű vendéglátós rendelés- és készletkezelő rendszer — BSc szakdolgozat.

Egy vendéglátóhely három szerepkörét szolgálja ki egyetlen webalkalmazásban:

- **Pincér** — asztalt nyit az alaprajzon, felveszi a rendelést, kiviszi az elkészült tételeket, számlát bont és zár.
- **Bárpultos** — Kanban-táblán látja a beérkező tételeket asztalonként csoportosítva, elkészíti őket, és a „Kész" gombbal **atomikusan levonja a receptúra szerinti alapanyag-készletet**.
- **Adminisztrátor** — felhasználók, termékek, receptúrák, alapanyagok és asztal-alaprajz kezelése, valamint számla- és forgalmi kimutatások.

Minden nézet Firestore `onSnapshot` feliratkozáson él: amit a bárpultos elkészültre állít, az azonnal megjelenik a pincér képernyőjén.

## Technológiák

| Réteg | Választás |
|---|---|
| Frontend | React + Vite + TypeScript (`strict`) |
| Stílus | Tailwind CSS + shadcn/ui |
| Útvonalak | React Router v6, szerepkör-őrzött |
| Űrlapok | React Hook Form + Zod (a sémák a Cloud Functions-szel közösek) |
| Adat | Firestore `onSnapshot`, típusos converterekkel |
| Backend | Firebase: Auth + Firestore + Cloud Functions + Hosting |
| Teszt | Vitest + Firebase Emulator Suite |

## Felépítés

```
src/            React app          — konvenciók: src/CLAUDE.md
functions/      Cloud Functions    — konvenciók: functions/CLAUDE.md
shared/         Zod sémák és típusok, mindkét oldal használja (@shared/*)
docs/           Részletes referencia (séma, biztonság, UI, döntésnapló)
scripts/seed.ts Emulátor feltöltése demó adatokkal
test/           Emulátor-alapú integrációs és security rules tesztek
```

## Fejlesztés

Két terminál kell:

```bash
npm install
npm run emulators     # Auth 9099 · Firestore 8080 · Functions 5001 · UI 4000
npm run seed          # demó adatok az emulátorba (külön terminál)
npm run dev           # Vite dev szerver
```

A dev build mindig az emulátorhoz csatlakozik (`src/lib/firebase/init.ts`) — soha ne mutasson éles Firestore-ra.

**Demó fiókok** (a `scripts/seed.ts` hozza létre):

| Szerepkör | Email | Jelszó |
|---|---|---|
| Adminisztrátor | `admin@rendel.io` | `Admin123#` |
| Bárpultos | `barpultos@rendel.io` | `Barman123#` |
| Pincér | `pincer@rendel.io` | `Pincer123#` |

## Tesztek

```bash
npm test                 # unit tesztek (egységváltás, HUF formázás, számlabontás, receptúra, Kanban csoportosítás)
npm run test:rules       # Firestore security rules — futó emulátort igényel
npm run test:integration # Cloud Functions integrációs tesztek — futó emulátort igényel
npm run test:all         # mind, saját emulátor-példányban
npm run lint
```

## Deploy

```bash
firebase deploy --only firestore          # rules + indexek
firebase deploy --only functions
npm run build && firebase deploy --only hosting
```

## Dokumentáció

| Téma | Hely |
|---|---|
| Teljes Firestore séma | `docs/FIRESTORE_SCHEMA.md` |
| Biztonsági modell és rules | `docs/SECURITY.md` |
| Színek, tipográfia, layout | `docs/UI_DESIGN.md` |
| Kódminták és buktatók | `docs/PATTERNS.md` |
| Tesztelési stratégia | `docs/TESTING.md` |
| Fejlesztési workflow | `docs/DEVELOPMENT.md` |
| **Architektúra-döntések naplója** | `docs/DECISIONS.md` |
