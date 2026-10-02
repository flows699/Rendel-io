# Rendel.io — Fejlesztési Terv

Minden mérföldkő egy önálló, demonstrálható állapotot jelent.
**Ne kezdj el új mérföldkövet, amíg az előzőt nem tudod végigklikkelni hibamentesen.**

A sorrend logikája: alapok → auth → adatréteg → admin (mert az admin által létrehozott adatoktól függ minden más) → pincér → bárpultos → számlázás → polish.

---

## M1 — Projekt alapok

**Cél:** minden eszköz be van üzemelve, az első commit megvan.

- [x] `git init` a `Rendel-io/` mappában, `.gitignore` rendben (node_modules, .env.local, emulator-data)
- [x] CLAUDE.md fájlok a helyükön (`/`, `src/`, `functions/`, `docs/`)
- [x] `shared/types/` mappa létrehozva, `tsconfig.app.json` és `vite.config.ts` path alias-ok (`@/*`, `@shared/*`)
- [x] Firebase init (`firebase init` → Firestore, Functions, Hosting, Emulators)
- [x] `functions/` TypeScript konfig rendben, `npm run build` hiba nélkül fut
- [x] Firebase emulators elindulnak: `npm run emulators`
- [x] `src/lib/firebase/init.ts` létrehozva: dev módban emulátorhoz csatlakozik

**✓ Kész, ha:** `npm run dev` + `npm run emulators` párhuzamosan fut, a böngészőben megjelenik a Vite default oldal, és az emulator UI elérhető `localhost:4000`-en.

---

## M2 — Hitelesítés (Auth)

**Cél:** be lehet lépni, ki lehet lépni, a role látható.

- [x] `shared/types/auth.ts` — `Role` típus (`'admin' | 'bartender' | 'waiter'`)
- [x] `AuthProvider` + `useAuth()` hook (`user`, `role`, `loading`)
  - `onIdTokenChanged` listener
  - `getIdTokenResult()` → custom claim kiolvasása
- [x] Login oldal (email + jelszó, shadcn Form + Zod validáció)
- [x] Logout gomb
- [x] `RequireRole` route guard komponens
- [x] Alap route struktúra: `/login`, `/admin/*`, `/bar/*`, `/pincer/*`, `/forbidden`
- [x] Bejelentkezés után role alapján redirect
- [x] Emulátorban kézzel létrehozott tesztfelhasználó (Firebase Auth emulator UI-ban)

**✓ Kész, ha:** be lehet lépni, a konzolban látható a role a custom claim-ből, rossz role-lal `/forbidden`-re dob, kijelentkezés működik.

---

## M3 — Adatréteg alapok

**Cél:** a Firestore séma le van kódolva, van seed adat, a hooks működnek.

- [x] `shared/types/firestore.ts` — Zod sémák minden kollekcióhoz (`User`, `Table`, `Product`, `Ingredient`, `Recipe`, `Order`, `OrderItem`, `Bill`)
- [x] `src/lib/firebase/converters.ts` — typed converter minden kollekcióhoz
- [x] `src/hooks/useFirestoreCollection.ts` és `useFirestoreDoc.ts` (typed, unsubscribe-ot visszaad)
- [x] `scripts/seed.ts` — emulátort feltölti:
  - 3 felhasználó (admin, bárpultos, pincér) custom claim-mel
  - 8 asztal
  - 20 termék (4-5 kategóriában)
  - 15 alapanyag
  - 10 receptúra
- [x] `npm run seed` parancs (`package.json` scripts-ben)

**✓ Kész, ha:** seed futtatás után a Firebase Emulator UI-ban láthatók az adatok, és egy egyszerű `onSnapshot` listener a konzolban kiírja a termékeket.

---

## M4 — Cloud Function #1: `createUser`

**Cél:** az admin tud felhasználót létrehozni a Firebase Admin SDK-val.

- [x] `functions/src/users/createUser.ts` — callable function
  - Input validáció Zod-dal (`@shared/` sémából)
  - `admin.auth().createUser()`
  - `admin.auth().setCustomUserClaims()` → role beállítása
  - `/users/{uid}` Firestore doc létrehozása
- [x] `functions/src/index.ts` exportálja
- [x] Frontend: `httpsCallable` wrapper a `src/features/users/api.ts`-ben
- [x] Admin UI: felhasználólista + "Új felhasználó" form (név, email, jelszó, role)
- [x] Felhasználó deaktiválása (`active: false`)

**✓ Kész, ha:** az admin létrehoz egy pincér felhasználót a UI-ból, az megjelenik az Auth emulátorban custom claim-mel, és az új felhasználóval be lehet lépni.

---

## M5 — Admin: Termékek & Alapanyagok

**Cél:** az admin kezeli a menüt és a raktárkészletet.

- [x] Terméklista — szűrhető kategória szerint, kereshető
- [x] Termék létrehozása / szerkesztése (shadcn Dialog + Form + Zod)
- [x] Termék soft delete (`active: false`)
- [x] Alapanyag lista — aktuális készletszinttel
- [x] Alapanyag létrehozása / szerkesztése (név, baseUnit, lowStockThreshold)
- [x] Készlet feltöltése (admin: `currentAmount` növelése, egyszerű input + mentés)

**✓ Kész, ha:** az admin CRUD-olja a termékeket és alapanyagokat, a változások azonnal megjelennek (onSnapshot), soft delete esetén eltűnik a listából.

---

## M6 — Admin: Receptúrák

**Cél:** minden termékhez receptet lehet rendelni, ami meghatározza a készletlevonást.

- [x] Receptúra-szerkesztő: termék kiválasztása → alapanyagok hozzáadása
- [x] Mennyiség + egység megadása (cl, dl, ml, g, db) — UI-ban convert, Firestore-ban mindig baseUnit
- [x] `lib/units.ts` — konverziós logika (cl→ml, dl→ml stb.)
- [x] Receptúra megjelenítése a termék mellett
- [x] Recept szerkesztése / törlése

**✓ Kész, ha:** egy Mojito receptjéhez beírsz "4 cl fehér rum"-ot, és a Firestore-ban `40` (ml) jelenik meg az alapanyag `amount` mezőjében.

---

## M7 — Pincér: Rendelésfelvétel

**Cél:** a pincér asztalt választ, és italt rendel.

- [x] Asztalnézet — asztalok státusszal (szabad/foglalt), color-coded kártyák
- [x] Asztal megnyitása → új `Order` létrehozása Firestore-ban
- [x] Digitális italap — termékek kategória szerint csoportosítva
- [x] Tétel hozzáadása a rendeléshez (`OrderItem` létrehozása, `priceHufSnapshot` mentése!)
- [x] Mennyiség módosítása, tétel törlése (csak `new` státuszban)
- [x] Rendelés összesítő (asztalon lévő tételek, végösszeg)
- [x] Rendelés leadása → `Order.status` megmarad `open`-nek, tételek `new` státuszba kerülnek

**✓ Kész, ha:** pincérként be tudsz lépni, asztalt választasz, 3 italt rendelsz, és a Firestore-ban megjelennek az `OrderItem`-ek `new` státusszal.

---

## M8 — Bárpultos: Kanban + `completeOrderItem` Cloud Function

**Cél:** a bárpultos látja a rendeléseket, és egy gombnyomásra levonja a készletet.

Ez a projekt **legkritikusabb mérföldköve** — itt fut a főbiztonság Cloud Function.

- [x] `functions/src/orders/completeOrderItem.ts`
  - Role validáció (claim-ből)
  - Firestore tranzakció: recept kiolvasása → készlet levonása → `OrderItem.status = 'ready'`
  - `INSUFFICIENT_STOCK` hiba, ha bármelyik alapanyag kevés
- [x] Kanban nézet — 3 oszlop: **Új / Folyamatban / Kész**
  - `collectionGroup('items').where('status', '==', 'new')` listener
  - Asztal szerint csoportosított kártyák
  - Minden kártyán: termék neve, mennyiség, asztalszám
- [x] "Folyamatba" gomb → `status: 'in_progress'` (kliens-oldali write)
- [x] "Kész" gomb → `httpsCallable('completeOrderItem')` hívás
- [x] Hibaüzenet, ha nincs elég alapanyag (toast + az érintett anyag neve)

**✓ Kész, ha:** bárpultosként megnyomod a "Kész" gombot egy Mojito-n, az `Ingredient` dokumentumban csökken a fehér rum készlete a recept szerint, és az `OrderItem` státusza `ready` lesz. Ellenőrzöd, hogy DevTools-ban a kliensből NEM lehet közvetlenül csökkenteni a készletet (security rules).

---

## M9 — Pincér: Kiszolgálás & Asztalnézet

**Cél:** a pincér látja, mi kész, és jelzi, hogy kihozta.

- [x] Rendelés állapota real-time frissül a pincér nézetben (zöld = kész)
- [x] "Kihozva" gomb → `OrderItem.status = 'served'` (kliens-oldali, engedélyezett)
- [x] Asztalon a tételek státuszonként csoportosítva (folyik / kész / kihozva)
- [x] Értesítés / vizuális jelzés, ha egy tétel elkészült (pl. pulzáló zöld badge)

**✓ Kész, ha:** pincér és bárpultos nézet egyszerre nyitva van két böngészőfülön, a bárpultos megnyomja a "Kész" gombot, és a pincér oldalán azonnal frissül a státusz.

---

## M10 — Számlázás

**Cél:** az asztalnál lehet számlát kérni és fizetni.

- [x] Futó számla — az asztal összes `served` tételének összege (valós idejű)
- [x] "Számla kérése" → `Bill` dokumentum létrehozása, tételek hozzárendelése
- [x] Számlabontás: tételeket lehet személyenként csoportosítani (drag or checkbox)
- [x] Mennyiség szerinti számlabontás: egy `Sör ×3` sorból darabszám-léptetővel is bontható (pl. 2-1 arányban), a sor doc-ja kettévágódik, `groupUnassignedItems` visszaolvasztja megjelenítéskor
- [x] Számla feloldása (fizetetlen számlánál): tételei visszakerülnek a kijelölhető listába, a számla törlődik
- [x] Minden rész-számla összege külön látható
- [x] "Fizetve" → `Bill.paid = true`, `Bill.paidAt = serverTimestamp()`
- [x] Asztal felszabadul, ha minden Bill fizetve (`Table.status = 'free'`)

**✓ Kész, ha:** rendelsz 1× "Sör ×3" tételt, bontod 2-1 arányban két számlára, feloldod az egyiket, majd újra bontod és mindkettőt fizetettre állítod — az asztal visszaáll szabadra.

---

## M11 — Készletkezelés & Figyelmeztetések (Admin)

**Cél:** az admin látja a raktárat, és értesül a kritikus szintekről.

- [x] Raktárnézet — alapanyagok listája aktuális készletszinttel, vizuális low-stock jelzéssel
- [x] Alacsony készlet = piros badge / sáv, ha `currentAmount < lowStockThreshold`
- [x] `onIngredientUpdate` Cloud Function (opcionális) — küszöb átlépésekor flag beállítása
- [x] Admin dashboard: rövid összefoglaló (nyitott asztalok száma, low-stock anyagok)

**✓ Kész, ha:** a bárpultos felhasznál alapanyagot, és az admin nézetben látható a csökkent készlet, alacsony szintnél piros jelzéssel.

---

## M12 — Tesztek & Minőség

**Cél:** a kritikus logika tesztelt, a security rules auditálva.

**Kötelező tesztek (Vitest):**
- [x] `lib/units.ts` — minden konverziós eset (cl→ml, dl→ml, g, db)
- [x] `lib/format.ts` — HUF formázás edge case-ek
- [x] `features/billing/` — számlabontás, végösszeg számítás
- [x] `features/recipes/` — recept alapján számított alapanyag-felhasználás

**Cloud Function integrációs tesztek (Emulator):**
- [x] `completeOrderItem` — happy path, insufficient stock, wrong role, concurrent calls
- [x] `createUser` — happy path, wrong role, duplicate email

**Firestore rules tesztek:**
- [x] Minden kollekcióhoz: allow és deny esetek minden role-ra

**Általános:**
- [x] Toast üzenetek minden kritikus hibához (insufficient stock, network error, stb.)
- [x] Loading state-ek (Skeleton komponensek)
- [x] Responsive: tablet (768px) és desktop (1280px) ellenőrzés

**✓ Kész, ha:** `npm test` zölden fut, az emulator-alapú tesztek is átmennek, 1 tábla laptop és 1 telefon/tablet böngészőn manuálisan kipróbálva.

---

## M13 — Deploy & Bemutatásra kész állapot

**Cél:** éles Firebase projekten fut, demózható.

- [x] Firebase projekt létrehozása a console-ban (ha eddig csak emulátorral ment)
- [x] `.env.local` → production Firebase config
- [x] Firestore security rules és indexes deploy: `firebase deploy --only firestore`
- [x] Functions deploy: `firebase deploy --only functions`
- [x] Hosting deploy: `npm run build && firebase deploy --only hosting`
- [x] Éles adatbázis feltöltése kezdeti adatokkal (admin user, pár termék/alapanyag)
- [ ] Végig smoke test: admin → pincér → bárpultos → számlázás flow
- [x] `docs/DECISIONS.md` naprakész (minden fontosabb döntés dokumentálva)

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

---

## M14 — Hiánypótlás a védésre (2026-09-20)

**Cél:** ami a doksiban szerepel, az igaz is legyen a kódra, és a flow telefonról/tabletről végigkattintható legyen.

**Reszponzív & touch:**
- [x] `SidebarLayout`: off-canvas drawer `md` alatt, hamburger top bar — mindhárom szerepkör örökli
- [x] `BarArea` átállítva a közös `SidebarLayout`-ra (útvonal-alapú Kanban / Alaprajz tabok)
- [x] Touch targetek 44px-re: `OrderPage` ± és „Kihozva", `BillingDialog` fizetés / borravaló / feloldás, `OrderItemCard` gombok
- [x] `OrderPage` layout: hibás `100vh-56px` javítva, kosár mobilon a menü alá kerül
- [x] `FloorPlan`: 0.45-ös minimum skála + görgethető vászon, üres állapot üzenet

**Korrektség & biztonság:**
- [x] `firestore.rules`: a waiter `table.status` írása értékre is ellenőrzött (`free` / `occupied`)
- [x] `firestore.rules`: `orders` header update szűkítve (`status` + `updatedAt`, waiter/admin); a bárpultos kizárva
- [x] `markBillPaid` egyetlen tranzakcióban zár — párhuzamos fizetésnél sem ragad be az asztal
- [x] „Asztal szerkesztése" csak adminnak jelenik meg a `TableActionMenu`-ben
- [x] Rules tesztek mindkét új szabály allow és deny ágára

**UX & konzisztencia:**
- [x] Kanban: `createdAt` szerinti sorrend + asztal szerinti csoportosítás (`groupByTable` + unit tesztek)
- [x] Közös `ConfirmDialog` a destruktív műveletekre (termék, alapanyag, felhasználó, tétel lemondása)
- [x] Közös `StatusBadge` + `status-colors.ts`; a floor plan ready-badge-e is pulzál
- [x] Kereső a pincér italapján
- [x] INSUFFICIENT_STOCK toast a doksi szerinti szöveggel (alapanyag neve + teendő)

**Doksi ↔ kód:**
- [x] i18n és Zustand mandátum törölve, indoklás a DECISIONS.md-ben
- [x] `UI_DESIGN.md`: Figtree font, dark mode állítás törölve, StatusBadge hivatkozás javítva
- [x] `SECURITY.md` és `functions/CLAUDE.md` a tényleges rules-hoz és 7 függvényhez igazítva
- [x] `Order.totalHuf` eltávolítva; `lowStockFlagUpdatedAt` felvéve a sémába
- [x] Nem használt composite indexek törölve
- [x] README kicserélve a Vite sablonról
- [x] `npm run lint` 0 warning

**Nyitva maradt (opcionális):**
- [x] React error boundary (ma bármelyik render-hiba fehér képernyő) — M20
- [x] Valódi 404 oldal (ma minden ismeretlen URL a role-kezdőlapra dob) — M20

---

## M15 — Védés előtti finomhangolás (2026-09-20)

**Cél:** a saját jegyzetekben maradt öt pont lezárása.

- [x] Vissza gomb a rendelés oldal tetejére (ma csak a kosár alján van, mobilon görgetni kell érte)
- [x] Bár: tétel visszamozgatása „Folyamatban" → „Új" (rules ág + optimista UI)
- [x] Issue: a zöld asztal pirosra vált akkor is, ha rendelés nélkül lépnek ki — az asztal csak az első tételnél legyen foglalt
- [x] Admin Áttekintés: a „Bárpult sor" stat kártya törlése
- [x] Euróval fizetés: admin által állított árfolyam, a Bill rögzíti a pénznemet / árfolyamot / fizetett összeget

**Közben felderítve:** az integrációs tesztek hitelesítetlen klienssel futottak és a
functions emulátor más projekt-id alatt szolgált ki — mindkettő javítva, `npm run test:all`
mostantól végig zöld (127 unit + 67 rules + 24 integrációs).

- [x] Javítva: a pincér „Asztal felszabadítása" gombja rules-ba ütközött (`status` + `reservation` páros írás) — a waiter ág mostantól engedi a foglalás **törlését** (beírását nem)

---

## M16 — Védés előtti megerősítés (2026-09-20)

**Cél:** a felderítésben talált integritás-rések lezárása, majd audit trail és riportok.

### Fázis 0 — integritás-rések

- [x] `firestore.rules`: a `new` tétel update ága `hasOnly(['status','quantity'])` + `quantity is int && > 0`
      (eddig bármely mező írható volt → `quantity: -100` a „Kész" gombon át **készletet hozott létre**)
- [x] `completeOrderItem`: független mennyiség-ellenőrzés a tranzakción belül (defense in depth)
- [x] 8 rules teszt az engedett/tiltott kulcsokra + 2 integrációs teszt hamisított mennyiségre
- [x] `saveIngredient` szétbontva `createIngredient` / `updateIngredient`-re — a szerkesztés
      többé nem írja a `currentAmount`-ot (eddig visszaírta a levont készletet)
- [x] `revokeRefreshTokens` a `deactivateUser`-ben és szerepkör-váltáskor az `updateUser`-ben
- [x] 3 integrációs teszt a session-visszavonásra
- [x] Három bejegyzés a `docs/DECISIONS.md`-be

**Állapot:** `npm run test:all` zöld — 127 unit + **75** rules (volt 67) + **29** integrációs (volt 24).

### Hátralévő fázisok

A részletes terv: `~/.claude/plans/compressed-enchanting-catmull.md`

A scope a védésre szűkítve: ami nem hoz jegyet és csak kockázatot ad a zöld
tesztekre, az az **M17 — Jövőbeli továbbfejlesztés** szakaszba került.

- [x] **1.** Szerveroldali korrektség — lásd lent
- [x] **2.** `stockMovements` audit trail — M21
- [x] **3.** Doksi ↔ kód — ~~`@shared` a `functions/`-ben~~ (kész az 1. fázisban), ~~converter-validáció íráskor~~ (kész az M22-ben), ~~RTL telepítése~~ (kész az M20-ban)
- [x] **4.** Robusztusság — error boundary, 9 hiányzó `onSnapshot` hibakezelő, 404 oldal — M20
- [x] **8.** `useAllBills` korlátozása (korlátlan query — valódi hiba) — M20

**Vonal a védés előtt:** M13 smoke test → error boundary → `onSnapshot`
hibakezelők → `useAllBills` limit. Utána **kódfagyasztás**, és a dolgozat
szövege következik.

### Fázis 1 — szerveroldali korrektség

Közös gyökér mindenhez: **a kliens Firestore SDK nem tud lekérdezést futtatni
tranzakción belül, az Admin SDK igen.** Minden több-dokumentumos döntés, ami
lekérdezésen múlik, szerverre került.

- [x] `@shared` a `functions/`-ben (a 3.1 előrehozva, az 1.2 előfeltétele):
      `rootDir: ".."`, egyetlen `src/shared.ts` barrel, `RoleSchema` a kézzel
      másolt enumok helyett. Path alias **nem** jó: a `tsc` nem írja át az
      emittált `require()`-eket. `src/lib/currency.ts` → `shared/lib/currency.ts`
- [x] `settleBill` callable — a testvér-számla lekérdezés a tranzakción **belül**;
      a `totalHuf` újraszámolva a hivatkozott tételekből (`BILL_TOTAL_MISMATCH`);
      EUR-árfolyam a beállított értékhez kötve; kiszámlázatlan `served` tétel
      blokkolja az asztal felszabadítását; `orderId`/`tableId` a számla doc-jából
- [x] `openOrder` callable — a check-then-act helyett tranzakción belüli
      létezés-lekérdezés; `waiterId` a hívó tokenjéből
- [x] `completeOrderItem`: `as` cast helyett Zod parse (item / recept / alapanyag);
      recept nélküli termék = nem készletkövetett, **naplózva**; hiányzó
      alapanyag-doc mostantól kemény hiba (eddig némán kihagyta)
- [x] User-callable-ök: „jogosultság elvétele előbb, megadása utoljára" +
      kompenzáció (`createUser` törli a félkész fiókot, `updateUser` visszaállítja
      a claim-et); `set(merge)` az `update()` helyett; közös `requireRole`
- [x] Új őrök: admin nem módosíthatja a saját szerepkörét; az **utolsó aktív
      admin** nem fokozható le / deaktiválható / törölhető
- [x] `releaseBill` a számla saját `orderId`-jét használja, nem a hívóét
- [x] `saveTable` szétbontva `createTable` / `updateTable`-re — a szerkesztés
      többé nem írja vissza az alaprajzi geometriát és a közben beállt státuszt
- [x] `freeTable` elutasít, ha az asztal rendeléséhez fizetetlen számla tartozik
- [x] `firestore.rules`: `/bills` update → `if false` (csak `settleBill`);
      `/orders` create → `if false` (csak `openOrder`); `/bills` create kulcsra
      és értékre pinelve, benne `createdAt == request.time`
- [x] Dokumentáció: 5 bejegyzés a `DECISIONS.md`-be (köztük a 2026-02-15-i döntés
      felülvizsgálata), `SECURITY.md`, `functions/CLAUDE.md`, gyökér `CLAUDE.md`

**Állapot:** `npm run test:all` zöld — 127 unit + **78** rules (volt 75) +
**61** integrációs (volt 29). Új suite-ok: `settleBill.test.ts`, `userAdmin.test.ts`.

**Átvitt:** az 1.6 (készlet-visszavezetés) a 2. fázisba — a `stockMovements`
főkönyv után `reversal` típusú mozgásként adódik, előtte nem.

---

## M17 — Jövőbeli továbbfejlesztés (a szakdolgozat scope-ján kívül)

Ezek a pontok valós javítások, de a védésen nem hoznak pontot: vagy tisztán
belső kódminőség, vagy production-szintű üzemeltetési igény. Zöld tesztek
mellett hozzájuk nyúlni a védés előtt nettó kockázat. A dolgozat
„Továbbfejlesztési lehetőségek" fejezetébe viszont jól illenek.

**Üzemeltetés / robusztusság**
- Offline támogatás (Firestore perzisztencia, sorba állított írások, újracsatlakozás)
- Riportok és kimutatások: `paidAt` szerinti csoportosítás, napi/havi forgalmi
  kimutatás, termékenkénti fogyás — ez önálló feature, nem hardening

**Kódminőség (egykori 5. fázis)**
- Hook-konszolidáció (átfedő `useFirestore*` wrapperek összevonása)
- Duplikált címke-térképek egy közös forrásba
- Latens render-loop felszámolása

**UX / akadálymentesítés (egykori 6. fázis)**
- Drawer fókuszkezelés (focus trap, `Esc`, visszaadott fókusz)
- `DialogDescription` minden dialógusra
- Live region a státuszváltozásokhoz (képernyőolvasó)
- Táblázat-görgetés kis kijelzőn

**Tesztek (egykori 7. fázis)**
- Az integrációs tesztek ne replikálják a tesztelt kód logikáját
- 5 jelenleg teszteletlen függvény lefedése

---

## M18 — Megjelenés: design polish + témaválasztó (2026-09-21)

- [x] Téma infrastruktúra: `src/lib/theme.ts` (Zod-dal validált localStorage pref) + `ThemeProvider`, villanásmentes init az `index.html`-ben
- [x] Világos / Sötét / Rendszer mód + 4 akcentszín (Borvörös, Olíva, Éjkék, Borostyán) — eszközönként
- [x] `ThemePicker` a Beállítások „Megjelenés" szekciójában, `ThemeToggle` a sidebarban (minden szerepkörnek)
- [x] Nyers Tailwind színek → tokenek (`success` / `warning` / `info` / `destructive`), hogy sötét módban is olvasható legyen
- [x] Sidebar: ikonok (hugeicons), márkajel, felhasználó blokk; saját favicon; `lang="hu"`, cím „Rendel.io"
- [x] Egységes `PageHeader`, táblázat-stílus, Dashboard ikonos stat-kártyák, kétoszlopos login
- [x] Tesztek: `src/lib/theme.test.ts`

---

## M19 — Áttekintés bővítése: élő üzemi nézet (2026-09-21)

**Cél:** az admin belépéskor azt lássa, mi igényel most figyelmet.

- [x] `src/features/dashboard/` — egy `useDashboardLive` hook (nyitott rendelések + a mai / legrégebbi nyitott asztal óta létrejött tételek, egyetlen collection-group lekérdezéssel)
- [x] Pult-sor kártya: új / készül / kész darabszám, legrégebben váró új tétel és kiszolgálásra váró kész tétel kora (küszöb felett kiemelve)
- [x] Mai foglalások: időrendben, „Következő" és „Késik" jelöléssel
- [x] Nyitott asztalok táblázat: nyitva töltött idő (2 óra felett kiemelve), tételszám, futó összeg — a korábbi chip-lista helyett
- [x] Top termékek ma: darabszám és bevétel, arányjelző sávval
- [x] `useNow` hook (30 mp-es frissítés), `formatMinutes` a `lib/format.ts`-ben
- [x] `firestore.indexes.json`: `items.createdAt` collection-group field override
- [x] Tesztek: `src/features/dashboard/dashboard.test.ts`, `formatMinutes` a `format.test.ts`-ben

---

## M20 — Demó-biztonság és korlátozott lekérdezések (2026-09-29)

**Cél:** ne legyen olyan hiba, ami fehér képernyőt vagy örök „Betöltés…"-t
eredményez, és egyetlen live lekérdezés se legyen korlátlan.

### RTL-infrastruktúra

- [x] `jsdom` + `@testing-library/react` / `user-event` / `jest-dom` / `dom` telepítve
      (`--legacy-peer-deps` kell: a `@firebase/rules-unit-testing@5` `firebase@^12`-t kér,
      a projekt `firebase@11.10`-en van — **pre-existing konfliktus**, nem az RTL hozta)
- [x] `vite.config.ts`: `environment: 'jsdom'`, `setupFiles: ['./src/test-setup.ts']`
- [x] `src/test-setup.ts` — `jest-dom/vitest` + `afterEach(cleanup)`
- [x] A 10 meglévő logikai teszt jsdom alatt is zöld

### Fehér képernyő / örök spinner

- [x] `src/components/shared/ErrorBoundary.tsx` — `getDerivedStateFromError` +
      `componentDidCatch`; a `main.tsx`-ben `ThemeProvider > ErrorBoundary > AuthProvider`
      (témázott fallback, de az auth-hibát is elkapja). A „Kezdőlap" sima `<a>`, mert
      a boundary a router **fölött** van
- [x] `src/pages/NotFoundPage.tsx` + `App.tsx` catch-all a `Navigate to="/"` helyett;
      a három area-router (`AdminArea`, `BarArea`, `PincerArea`) is kapott catch-allt
- [x] `src/components/shared/AppSplash.tsx` — `RequireRole` és `RoleRedirect` `return null`
      helyett splash-t ad (eddig hidegindításkor fehér villanás)

### Hook-konszolidáció + hibakezelés

- [x] `useFirestoreCollection` / `useFirestoreDoc` elfogad `null` query-t / ref-et
      (`{ data: [], loading: false }`, feliratkozás nélkül) — ez kellett a paraméteres hookokhoz
- [x] 8 kézzel írt hook átírva a generikusra: `useTables`, `useProducts`, `useIngredients`,
      `useRecipes`, `useRecipe`, `useOrderItems`, `useActiveOrder`, `useBills`.
      Mind `error`-t is ad vissza; a `src/CLAUDE.md` „Data fetching" szabálya így valóra vált
- [x] `useSettings` már nem nyeli el az `error`-t
- [x] `useBarItems` és `useDashboardLive`: `error` state, és a `loading` hiba esetén is átfordul
      (a `useDashboardLive`-nál a második feliratkozás guardja miatt **mindkét** flag)
- [x] `useReadyItemsByTable` szándékosan marad `console.error`-nál — csak badge-eket díszít,
      nem birtokol képernyőt; a komment ezt kimondja
- [x] `src/components/shared/ErrorState.tsx` bekötve: `ProductsPage`, `IngredientsPage`,
      `BillsPage`, `DashboardPage`, `KanbanBoard`, `FloorPlan`, `OrderPage` (×2),
      `RecipeEditor`, `UserList`

### Korlátozott lekérdezések és a könyvelési hiba

- [x] `useAllBills` **törölve**, helyette `useOpenBills()` (`paid == false`, természetesen kicsi)
      és `useRecentPaidBills(sinceMs)` (`paid == true` + `paidAt >=` + `limit(500)`)
- [x] `BillsPage` időszak-korlátos ablakkal kérdez (nap → 30 nap, hét → 26 hét, hónap → 12 hónap);
      a fejléc szövege is ezt mondja. A `sinceMs` napkezdetre kerekítve stabil a feliratkozás
      (a `Date.now()` `useMemo`-ban lint-hiba: `react-hooks/purity`)
- [x] `aggregateBillsByPeriod` és a `RevenueChartCard` **`paidAt` szerint** könyvel, nem
      `createdAt` szerint — egy tegnap nyitott, ma fizetett számla eddig tegnapra könyvelődött
- [x] `useBills` `orderBy('createdAt','asc')`-ot kapott: a „1. számla / 2. számla" címkék eddig
      doc-id sorrendet követtek és bontás közben átszámozódhattak
- [x] `firestore.indexes.json`: 3 új `bills` composite index — `(orderId, createdAt)`,
      `(paid, createdAt DESC)`, `(paid, paidAt DESC)`. **Deploy kell**, az emulátor nem szól értük

### Tesztek

- [x] `ErrorBoundary.test.tsx` (4 eset) és `NotFoundPage.test.tsx` — az első két `.test.tsx`
- [x] `billing.test.ts` aggregációs esetei átírva `paidAt`-ra, + új eset:
      „tegnap nyitott, ma fizetett → mai bevétel"

**Állapot:** `npm run test:all` zöld — **165 unit** (volt 159) + 78 rules + 61 integrációs.
`npm run lint` 0 warning, `npm run build` hibátlan.

**Hátralévő a tervből:** converter írás-validáció (`toFirestore` ma nem parse-ol),
a `docs/TESTING.md`-ben megnevezett 3 komponensteszt, és a `stockMovements` főkönyv.
Részletek: `~/.claude/plans/drifting-waddling-snail.md`

---

## M21 — `stockMovements` főkönyv (2026-09-29)

**Cél:** egy készletváltozás = egy főkönyvi sor, ugyanabban a tranzakcióban, hogy
`sum(delta) == currentAmount` minden alapanyagra igaz legyen — és hogy az
`/ingredients` rules végre lezárható legyen.

Kiindulás: a készlet **öt** ponton mozdulhatott, és egyik sem hagyott nyomot
(`completeOrderItem` `increment`-tel, `refillIngredient` **kliensről**,
`createIngredient`, a seed, és bármelyik admin közvetlenül a nem pinelt rules-on át).

### Séma és alapok
- [x] Integer készlet: `currentAmount`, `lowStockThreshold`, `RecipeIngredient.amount`
      → `z.number().int()`. Kodifikáció, nem migráció — a `convertToBaseUnit` már
      minden ágon kerekített. Az `IngredientDialog` resolvere is kapott `.int()`-et
- [x] `StockMovementSchema` + `StockMovementReasonSchema` (`sale`, `refill`,
      `correction`, `waste`, `reversal`); `balanceAfter` a főkönyvben, hogy join
      nélkül önellenőrző legyen; **nincs** `ingredientNameSnapshot` (indoklás a DECISIONS-ben)
- [x] `shared/lib/stock.ts` — `checkAdjustment`, `isReasonConsistent`,
      `ADMIN_ADJUST_REASONS` (a callable Zod-inputjának **és** a UI `Select`-jének közös forrása)
- [x] `stockMovementConverter` (kliensen csak olvasásra)
- [x] `onIngredientUpdate` **törölve** a két séma-mezővel együtt — a `lowStockFlag`-et
      senki nem olvasta, a főkönyvvel együtt pedig minden mozgásra tüzelt volna

### Írás-utak
- [x] `completeOrderItem`: `FieldValue.increment` helyett számított `balanceAfter` +
      `tx.create` a főkönyvi sorra, ugyanabban az iterációban. Recept nélküli termék
      **nulla** sort ír (tesztelve, hogy senki ne „javítsa" nulla-deltásra)
- [x] `adjustStock` callable (admin only) — előjeles delta, indok, megjegyzés,
      józansági korlátok, tranzakción belüli újraolvasás. A kliensoldali
      `refillIngredient` **törölve**
- [x] `reverseOrderItem` callable — „Újrakészítés" / „Sztornó". A visszaadandó
      mennyiséget a **főkönyvből** olvassa, nem a receptből számolja újra:
      korrektség + ingyen idempotencia + a „query tranzakción belül" **harmadik** példánya
- [x] `IngredientsPage`: a fire-and-forget feltöltés await-elve, toasttal, pending
      állapottal; hiba esetén a beírt érték megmarad. Új `StockAdjustDialog`
      (Feltöltés / Korrekció / Selejt + megjegyzés), új „Előzmény" gomb
- [x] Kanban Kész oszlop: Újrakészítés / Sztornó `ConfirmDialog` mögött, optimista
      státusz **nélkül** (a `useBarItems` szűrője kiejtené a `cancelled`-et)
- [x] Ráadás: `completeOrderItem` és `settleBill` már nem adja vissza a nyers
      `parsed.error.message`-et (a `functions/CLAUDE.md` saját szabálya tiltja)

### Lezárás és olvasás
- [x] `firestore.rules`: `/ingredients` create kulcsra és értékre pinelve
      (`currentAmount == 0`), update a négy leíró mezőre, delete tiltva;
      új `/stockMovements` blokk (admin olvas, create/update/delete `if false`)
- [x] Komment a rules-ba a **szándékosan hiányzó** `ready → new` ágról
- [x] `firestore.indexes.json`: `stockMovements` (`ingredientId`, `createdAt DESC`)
- [x] `useStockMovements` (`limit(50)`) + `StockHistoryDialog` — időpont, előjeles
      mozgás, ok, egyenleg, ki, megjegyzés; lábjegyzet a főkönyv kezdetéről
- [x] Seed: nyitó `refill` alapanyagonként, `sale` sorok a befejezett tételekre,
      egy `waste` és egy `correction` megjegyzéssel, egy sztornózott Negroni
      `sale`/`reversal` párral. Az alapanyag-doc a **futó végegyenleggel** íródik.
      Emulátoron ellenőrizve: 15 alapanyag, 38 mozgás, `sum(delta) === currentAmount`

### Tesztek
- [x] `src/lib/stock.test.ts` — 14 eset
- [x] Rules: új `/stockMovements` blokk (7) + az `/ingredients` blokk átírva (7).
      **Módszer:** a deny teszteket előbb, a **mai** rules ellen — ott mind a négy
      elhasalt, ez a bizonyíték, hogy a rés valódi. Utána a szigorítás → zöld
- [x] `completeOrderItem.test.ts` +3 (köztük az atomicitás-teszt: elutasított eladás
      után nulla sor és változatlan készlet), új `adjustStock.test.ts` (14) és
      `reverseOrderItem.test.ts` (10)
- [x] Egy meglévő rules teszt tervezetten átírva: a „restock" eset azt állította,
      hogy egy nem nulla készletű create **sikerül** — az az állítás magát a hibát állította

### Dokumentáció
- [x] 6 bejegyzés a `DECISIONS.md`-be, `/stockMovements` szakasz a `FIRESTORE_SCHEMA.md`-ben,
      a `SECURITY.md` invariáns-listája háromról négyre, mindkét `CLAUDE.md` frissítve
      (a gyökér §5 első kemény szabálya hamissá vált volna)

**Állapot:** `npm run test:all` zöld — **179 unit** (volt 165) + **91 rules** (volt 78)
+ **88 integrációs** (volt 61). `npm run lint` 0 warning, `npm run build` hibátlan.

**Deploy megtörtént (2026-10-02):** functions → hosting → rules → indexes, ebben a
sorrendben (a rules utoljára, különben az élesben futó régi bundle
`refillIngredient`-je permission-denied-be futott volna). A projekt közben
visszakerült a Blaze csomagra — enélkül a functions deploy nem megy, és **az
`openOrder` + `settleBill` az M16 óta sosem volt élesben**; most felkerültek.
Az `onIngredientUpdate` törölve élesben is. Artifact Registry takarítási szabály:
1 nap.

**Hátralévő:** converter írás-validáció (`toFirestore` ma nem parse-ol) és a
`docs/TESTING.md`-ben megnevezett 3 komponensteszt (a régi terv D blokkja),
majd az M13 smoke test éles projekten.

---

## M22 — Converter írás-validáció és a három komponensteszt (2026-10-02)

**Cél:** a gyökér `CLAUDE.md` §5 állítása („All Firestore writes go through typed
converters with Zod parsing") váljon igazzá, és a `docs/TESTING.md`-ben három éve
ott álló komponenstesztek létezzenek.

### Converter írás-validáció

- [x] `makeConverter` írás-sémát is kap (`schema.omit({ id: true })` + annak
      `.partial()`-ja), **egyszer**, a factory-ban. A hívó oldal nem változott:
      a `DocSchema<T>` az `Omit<ZodObject, 'parse'>`-ra épül, mert egy
      intersectionben a `ZodObject` saját `parse`-szignatúrája győzne, és
      visszaszélesítené az olvasás eredményét `Record<string, unknown>`-ra
- [x] `stubSentinels`: a `serverTimestamp()` `FieldValue`-ja nem tudja kielégíteni a
      `TimestampSchema`-t (nincs `seconds`/`nanoseconds`), ezért a parse
      **bemenetében** Timestamp-alakú stubra cserélődik. Csak felső szint — minden
      sentinel gyökér-szintű audit mező, a `reservation.time` pedig valódi
      `Timestamp.fromDate`
- [x] A `toFirestore` a **nyers** objektumot adja vissza, nem a `result.data`-t:
      a valódi sentinelnek el kell érnie a Firestore-t, és a Zod 4 `z.object()`
      levágja az ismeretlen kulcsokat — a parse-olt másolat csendes adatvesztés
      lenne pont a védő lépésben. Így a kulcsra pinelt rules dönt a stray mezőről
- [x] Merge-ág: `options.merge === true` vagy `mergeFields` → `.partial()` séma
- [x] Mindig dob. A hívó meglévő `.catch()`-e generikus magyar toastot ad, Zod-szöveg
      nem jut a UI-ra; a hibaüzenet a converter nevével kezdődik
- [x] `settings/api.ts` rákötve a `settingsConverter`-re — a `saveEurRate` eddig
      nyers `setDoc(..., { merge: true })` volt, a `settingsConverter.toFirestore`
      pedig halott kód (ahogy a `user`- és a `stockMovement`-é is)

**Hatókör, és miért nem nagyobb:** az SDK a `toFirestore`-t csak a `setDoc` /
`addDoc` / `WriteBatch.set` / `Transaction.set` útján hívja — az `updateDoc` és a
`Transaction.update` **nem** (az `applyFirestoreDataConverter` az első négyben
szerepel, az utolsó kettőben nem). A ~20 részleges írás a feature-ök `api.ts`-eiben
ezért nem is fedhető itt, és nem is kell: azokat a `firestore.rules` validálja
**értékre**, ami az M16 és az M21 munkája volt.

**Mellékes megfigyelés:** az SDK saját típusai már eddig is szétválasztották a két
esetet (a `toFirestore` overloadolt — options nélkül `WithFieldValue`, options-szal
`PartialWithFieldValue`), tehát a futásidejű ellenőrzés egy olyan szabályt tükröz,
amit a TypeScript csendben eddig is kikényszerített.

### Tesztek

- [x] `src/lib/firebase/converters.test.ts` — 19 eset: `id`-levágás, séma-sértés,
      sentinel-azonosság (`toBe`, nem `toEqual` — egy Timestamp-alakú stub itt
      1970-et írna a főkönyvbe), merge vs. full ág, és az, hogy egy ismeretlen
      kulcs **átjut** (ez bizonyítja, hogy a parse ellenőrzés és nem transzformáció)

### Doksi

- [x] `docs/PATTERNS.md` converter-szakasza a tényleges implementációra cserélve.
      A korábbi példa nem szedte le az `id`-t, tehát ha valaki lemásolja, **eltöri**
      a `/bills` írást, amit a `firestore.rules` kulcsra pontosan pinel
- [x] **Ugyanott egy negyedik hamis állítás:** a „Transactional update with
      `increment`" szakasz *ajánlott mintaként* mutatta a
      `currentAmount: increment(-required)`-et — amit a gyökér `CLAUDE.md` §5 az
      M21 óta kifejezetten **tilt** (a főkönyvnek `balanceAfter` kell). Átírva
      olvasd–számold–írd mintára a főkönyvi sorral együtt
- [x] `docs/DECISIONS.md`: egy bejegyzés a check-vs-transform döntésről, a sentinel
      kezeléséről, a mindig-dobásról és a converter/rules határvonalról
- [x] Gyökér `CLAUDE.md` §5: az állítás igaz lett, de a határa kimondva

### A három komponensteszt

A `docs/TESTING.md` három folyamatot nevezett meg; az RTL-infrastruktúra az M20-ban
elkészült, úgyhogy ez tisztán teszt-írás volt. **`vi.mock` precedens nem volt a
repóban** — ez a három teremtette meg.

- [x] `src/test-firebase.ts` — a `@/lib/firebase/init` helyettese. A valódi modul
      `import.meta.env.DEV` alatt (ami Vitestben igaz) emulátor-hosztokat csatol
      import-időben, tehát bármelyik tranzitív import a localhostra kötné a tesztet.
      Valódi, de csatlakoztatatlan Firestore-példányt ad, mert a komponensek igazi
      ref-eket építenek vele (`doc(db, 'tables', id)`), és azok validálnak
- [x] `OrderPage.test.tsx` (15) — tétel hozzáadása a helyes argumentumsorrenddel,
      mennyiség ±, az **1-es mennyiségen** a `−` megerősítést kér és addig **semmit
      nem ír**, lemondott tétel kimarad a kosárból és az összegből, kategória-szűrés,
      keresés, „Kihozva"
- [x] `KanbanBoard.test.tsx` (18) — státuszváltások, „✓ Kész" → `completeOrderItem`
      a helyes id-kkel, az optimista mozgatás **a callable előtt** fut
      (`invocationCallOrder`), `INSUFFICIENT_STOCK` → pontos magyar toast,
      sztornó/újrakészítés `ConfirmDialog` mögött, és hogy a visszavezetés
      **nem** állít optimista státuszt (a `handleComplete`-tel való aszimmetria szándékos)
- [x] `BillingDialog.test.tsx` (26) — kijelölés → futó összeg kötése, részleges
      bontás (2 / 3), `createBill` argumentumai, borravaló, euró-fizetés
      árfolyammal és árfolyam nélkül, a „minden fizetve → asztal felszabadul" effekt
      mindhárom ága. A `../utils` és a `@shared/lib/currency` **valódi** maradt
- [x] Pénzösszegek assertje a `formatHuf`-on keresztül: a Node ICU-ja `4800`-at ad,
      a böngésző `4 800`-at, és nem a szeparátor a tárgy
- [x] Mutációs próba: az `addOrderItem` argumentumcseréje és az
      `INSUFFICIENT_STOCK` toast elírása **mindkettő elhasalt** — a tesztek nem
      üresjáratban futnak

### Doksi (2. pont)

- [x] `docs/TESTING.md`: a három teszt felsorolva, a „drag to status column" javítva
      (**nincs** drag & drop, az `OrderItemCard` gombjai váltanak státuszt), és
      leírva, hogyan izoláltak
- [x] **Két további hamis hivatkozás ugyanott:** a `test/firebase-test-utils.ts`
      és a `.github/workflows/test.yml` **egyike sem létezik** (nincs `.github`
      könyvtár sem). Mindkettő a tényleges állapotra cserélve
- [x] **Ötödik hamis állítás, a `docs/DEVELOPMENT.md:59`-ben:** „Pre-commit hook
      (via Husky) runs eslint + tsc --noEmit" — nincs Husky, és a `.git/hooks/`
      egyetlen nem-sample fájlt sem tartalmaz. Kicserélve a kézi gate-re

**Állapot:** `npm run test:all` zöld — **257 unit** (volt 179) + **91 rules** +
**88 integrációs**. `npm run lint` 0 warning, `npm run build` hibátlan.

**Hátralévő:** az M13 smoke test éles projekten, telefonról. Utána kódfagyasztás.
