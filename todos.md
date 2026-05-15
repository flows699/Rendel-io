# Rendel.io — Fejlesztési Terv

Minden mérföldkő egy önálló, demonstrálható állapotot jelent.
**Ne kezdj el új mérföldkövet, amíg az előzőt nem tudod végigklikkelni hibamentesen.**

A sorrend logikája: alapok → auth → adatréteg → admin (mert az admin által létrehozott adatoktól függ minden más) → pincér → bárpultos → számlázás → polish.

---

## M1 — Projekt alapok

**Cél:** minden eszköz be van üzemelve, az első commit megvan.

- [ ] `git init` a `Rendel-io/` mappában, `.gitignore` rendben (node_modules, .env.local, emulator-data)
- [ ] CLAUDE.md fájlok a helyükön (`/`, `src/`, `functions/`, `docs/`)
- [ ] `shared/types/` mappa létrehozva, `tsconfig.app.json` és `vite.config.ts` path alias-ok (`@/*`, `@shared/*`)
- [ ] Firebase init (`firebase init` → Firestore, Functions, Hosting, Emulators)
- [ ] `functions/` TypeScript konfig rendben, `npm run build` hiba nélkül fut
- [ ] Firebase emulators elindulnak: `firebase emulators:start`
- [ ] `src/lib/firebase/init.ts` létrehozva: dev módban emulátorhoz csatlakozik

**✓ Kész, ha:** `npm run dev` + `firebase emulators:start` párhuzamosan fut, a böngészőben megjelenik a Vite default oldal, és az emulator UI elérhető `localhost:4000`-en.

---

## M2 — Hitelesítés (Auth)

**Cél:** be lehet lépni, ki lehet lépni, a role látható.

- [ ] `shared/types/auth.ts` — `Role` típus (`'admin' | 'bartender' | 'waiter'`)
- [ ] `AuthProvider` + `useAuth()` hook (`user`, `role`, `loading`)
  - `onIdTokenChanged` listener
  - `getIdTokenResult()` → custom claim kiolvasása
- [ ] Login oldal (email + jelszó, shadcn Form + Zod validáció)
- [ ] Logout gomb
- [ ] `RequireRole` route guard komponens
- [ ] Alap route struktúra: `/login`, `/admin/*`, `/bar/*`, `/pincer/*`, `/forbidden`
- [ ] Bejelentkezés után role alapján redirect
- [ ] Emulátorban kézzel létrehozott tesztfelhasználó (Firebase Auth emulator UI-ban)

**✓ Kész, ha:** be lehet lépni, a konzolban látható a role a custom claim-ből, rossz role-lal `/forbidden`-re dob, kijelentkezés működik.

---

## M3 — Adatréteg alapok

**Cél:** a Firestore séma le van kódolva, van seed adat, a hooks működnek.

- [ ] `shared/types/firestore.ts` — Zod sémák minden kollekcióhoz (`User`, `Table`, `Product`, `Ingredient`, `Recipe`, `Order`, `OrderItem`, `Bill`)
- [ ] `src/lib/firebase/converters.ts` — typed converter minden kollekcióhoz
- [ ] `src/hooks/useFirestoreCollection.ts` és `useFirestoreDoc.ts` (typed, unsubscribe-ot visszaad)
- [ ] `scripts/seed.ts` — emulátort feltölti:
  - 3 felhasználó (admin, bárpultos, pincér) custom claim-mel
  - 8 asztal
  - 20 termék (4-5 kategóriában)
  - 15 alapanyag
  - 10 receptúra
- [ ] `npm run seed` parancs (`package.json` scripts-ben)

**✓ Kész, ha:** seed futtatás után a Firebase Emulator UI-ban láthatók az adatok, és egy egyszerű `onSnapshot` listener a konzolban kiírja a termékeket.

---

## M4 — Cloud Function #1: `createUser`

**Cél:** az admin tud felhasználót létrehozni a Firebase Admin SDK-val.

- [ ] `functions/src/users/createUser.ts` — callable function
  - Input validáció Zod-dal (`@shared/` sémából)
  - `admin.auth().createUser()`
  - `admin.auth().setCustomUserClaims()` → role beállítása
  - `/users/{uid}` Firestore doc létrehozása
- [ ] `functions/src/index.ts` exportálja
- [ ] Frontend: `httpsCallable` wrapper a `src/features/users/api.ts`-ben
- [ ] Admin UI: felhasználólista + "Új felhasználó" form (név, email, jelszó, role)
- [ ] Felhasználó deaktiválása (`active: false`)

**✓ Kész, ha:** az admin létrehoz egy pincér felhasználót a UI-ból, az megjelenik az Auth emulátorban custom claim-mel, és az új felhasználóval be lehet lépni.

---

## M5 — Admin: Termékek & Alapanyagok

**Cél:** az admin kezeli a menüt és a raktárkészletet.

- [ ] Terméklista — szűrhető kategória szerint, kereshető
- [ ] Termék létrehozása / szerkesztése (shadcn Dialog + Form + Zod)
- [ ] Termék soft delete (`active: false`)
- [ ] Alapanyag lista — aktuális készletszinttel
- [ ] Alapanyag létrehozása / szerkesztése (név, baseUnit, lowStockThreshold)
- [ ] Készlet feltöltése (admin: `currentAmount` növelése, egyszerű input + mentés)

**✓ Kész, ha:** az admin CRUD-olja a termékeket és alapanyagokat, a változások azonnal megjelennek (onSnapshot), soft delete esetén eltűnik a listából.

---

## M6 — Admin: Receptúrák

**Cél:** minden termékhez receptet lehet rendelni, ami meghatározza a készletlevonást.

- [ ] Receptúra-szerkesztő: termék kiválasztása → alapanyagok hozzáadása
- [ ] Mennyiség + egység megadása (cl, dl, ml, g, db) — UI-ban convert, Firestore-ban mindig baseUnit
- [ ] `lib/units.ts` — konverziós logika (cl→ml, dl→ml stb.)
- [ ] Receptúra megjelenítése a termék mellett
- [ ] Recept szerkesztése / törlése

**✓ Kész, ha:** egy Mojito receptjéhez beírsz "4 cl fehér rum"-ot, és a Firestore-ban `40` (ml) jelenik meg az alapanyag `amount` mezőjében.

---

## M7 — Pincér: Rendelésfelvétel

**Cél:** a pincér asztalt választ, és italt rendel.

- [ ] Asztalnézet — asztalok státusszal (szabad/foglalt), color-coded kártyák
- [ ] Asztal megnyitása → új `Order` létrehozása Firestore-ban
- [ ] Digitális italap — termékek kategória szerint csoportosítva
- [ ] Tétel hozzáadása a rendeléshez (`OrderItem` létrehozása, `priceHufSnapshot` mentése!)
- [ ] Mennyiség módosítása, tétel törlése (csak `new` státuszban)
- [ ] Rendelés összesítő (asztalon lévő tételek, végösszeg)
- [ ] Rendelés leadása → `Order.status` megmarad `open`-nek, tételek `new` státuszba kerülnek

**✓ Kész, ha:** pincérként be tudsz lépni, asztalt választasz, 3 italt rendelsz, és a Firestore-ban megjelennek az `OrderItem`-ek `new` státusszal.

---

## M8 — Bárpultos: Kanban + `completeOrderItem` Cloud Function

**Cél:** a bárpultos látja a rendeléseket, és egy gombnyomásra levonja a készletet.

Ez a projekt **legkritikusabb mérföldköve** — itt fut a főbiztonság Cloud Function.

- [ ] `functions/src/orders/completeOrderItem.ts`
  - Role validáció (claim-ből)
  - Firestore tranzakció: recept kiolvasása → készlet levonása → `OrderItem.status = 'ready'`
  - `INSUFFICIENT_STOCK` hiba, ha bármelyik alapanyag kevés
- [ ] Kanban nézet — 3 oszlop: **Új / Folyamatban / Kész**
  - `collectionGroup('items').where('status', '==', 'new')` listener
  - Asztal szerint csoportosított kártyák
  - Minden kártyán: termék neve, mennyiség, asztalszám
- [ ] "Folyamatba" gomb → `status: 'in_progress'` (kliens-oldali write)
- [ ] "Kész" gomb → `httpsCallable('completeOrderItem')` hívás
- [ ] Hibaüzenet, ha nincs elég alapanyag (toast + az érintett anyag neve)

**✓ Kész, ha:** bárpultosként megnyomod a "Kész" gombot egy Mojito-n, az `Ingredient` dokumentumban csökken a fehér rum készlete a recept szerint, és az `OrderItem` státusza `ready` lesz. Ellenőrzöd, hogy DevTools-ban a kliensből NEM lehet közvetlenül csökkenteni a készletet (security rules).

---

## M9 — Pincér: Kiszolgálás & Asztalnézet

**Cél:** a pincér látja, mi kész, és jelzi, hogy kihozta.

- [ ] Rendelés állapota real-time frissül a pincér nézetben (zöld = kész)
- [ ] "Kihozva" gomb → `OrderItem.status = 'served'` (kliens-oldali, engedélyezett)
- [ ] Asztalon a tételek státuszonként csoportosítva (folyik / kész / kihozva)
- [ ] Értesítés / vizuális jelzés, ha egy tétel elkészült (pl. pulzáló zöld badge)

**✓ Kész, ha:** pincér és bárpultos nézet egyszerre nyitva van két böngészőfülön, a bárpultos megnyomja a "Kész" gombot, és a pincér oldalán azonnal frissül a státusz.

---

## M10 — Számlázás

**Cél:** az asztalnál lehet számlát kérni és fizetni.

- [ ] Futó számla — az asztal összes `served` tételének összege (valós idejű)
- [ ] "Számla kérése" → `Bill` dokumentum létrehozása, tételek hozzárendelése
- [ ] Számlabontás: tételeket lehet személyenként csoportosítani (drag or checkbox)
- [ ] Minden rész-számla összege külön látható
- [ ] "Fizetve" → `Bill.paid = true`, `Bill.paidAt = serverTimestamp()`
- [ ] Asztal felszabadul, ha minden Bill fizetve (`Table.status = 'free'`)

**✓ Kész, ha:** 4 italt rendelsz, 2-2 arányban bontod számlára, mindkettőt fizetettre állítod, az asztal visszaáll szabadra.

---

## M11 — Készletkezelés & Figyelmeztetések (Admin)

**Cél:** az admin látja a raktárat, és értesül a kritikus szintekről.

- [ ] Raktárnézet — alapanyagok listája aktuális készletszinttel, vizuális low-stock jelzéssel
- [ ] Alacsony készlet = piros badge / sáv, ha `currentAmount < lowStockThreshold`
- [ ] `onIngredientUpdate` Cloud Function (opcionális) — küszöb átlépésekor flag beállítása
- [ ] Admin dashboard: rövid összefoglaló (nyitott asztalok száma, low-stock anyagok)

**✓ Kész, ha:** a bárpultos felhasznál alapanyagot, és az admin nézetben látható a csökkent készlet, alacsony szintnél piros jelzéssel.

---

## M12 — Tesztek & Minőség

**Cél:** a kritikus logika tesztelt, a security rules auditálva.

**Kötelező tesztek (Vitest):**
- [ ] `lib/units.ts` — minden konverziós eset (cl→ml, dl→ml, g, db)
- [ ] `lib/format.ts` — HUF formázás edge case-ek
- [ ] `features/billing/` — számlabontás, végösszeg számítás
- [ ] `features/recipes/` — recept alapján számított alapanyag-felhasználás

**Cloud Function integrációs tesztek (Emulator):**
- [ ] `completeOrderItem` — happy path, insufficient stock, wrong role, concurrent calls
- [ ] `createUser` — happy path, wrong role, duplicate email

**Firestore rules tesztek:**
- [ ] Minden kollekcióhoz: allow és deny esetek minden role-ra

**Általános:**
- [ ] Toast üzenetek minden kritikus hibához (insufficient stock, network error, stb.)
- [ ] Loading state-ek (Skeleton komponensek)
- [ ] Responsive: tablet (768px) és desktop (1280px) ellenőrzés

**✓ Kész, ha:** `npm test` zölden fut, az emulator-alapú tesztek is átmennek, 1 tábla laptop és 1 telefon/tablet böngészőn manuálisan kipróbálva.

---

## M13 — Deploy & Bemutatásra kész állapot

**Cél:** éles Firebase projekten fut, demózható.

- [ ] Firebase projekt létrehozása a console-ban (ha eddig csak emulátorral ment)
- [ ] `.env.local` → production Firebase config
- [ ] Firestore security rules és indexes deploy: `firebase deploy --only firestore`
- [ ] Functions deploy: `firebase deploy --only functions`
- [ ] Hosting deploy: `npm run build && firebase deploy --only hosting`
- [ ] Éles adatbázis feltöltése kezdeti adatokkal (admin user, pár termék/alapanyag)
- [ ] Végig smoke test: admin → pincér → bárpultos → számlázás flow
- [ ] `docs/DECISIONS.md` naprakész (minden fontosabb döntés dokumentálva)

**✓ Kész, ha:** a védésen a telefoneodról megnyitva demonstrálható az egész flow, és a témavezetőd bármely architektúra-döntésre kapsz egy mondatos, szakmai választ a DECISIONS.md-ből.

---

## Sorrend összefoglalva

```
M1 Alapok → M2 Auth → M3 Adatréteg → M4 createUser CF
→ M5 Termékek/Alapanyagok → M6 Receptúrák
→ M7 Rendelésfelvétel → M8 Kanban + completeOrderItem CF  ← kulcsmérföldkő
→ M9 Kiszolgálás → M10 Számlázás → M11 Készletkezelés
→ M12 Tesztek → M13 Deploy
```

**Ha időhiány fenyeget**, az M11 (`onIngredientUpdate` trigger) és a számlabontás (M10-ből) elhagyható a minimális bemutatható verzióhoz. A többi nem.