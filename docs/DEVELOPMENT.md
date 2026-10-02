# Development Workflow

## Initial setup (once)

```bash
# Frontend deps
npm install

# Functions deps
cd functions && npm install && cd ..

# Firebase setup
firebase login
firebase use <project-id>

# shadcn/ui init
npx shadcn@latest init
```

## Daily dev loop

Run three terminals in parallel:

```bash
# Terminal 1: Firebase emulators (auth, firestore, functions, hosting)
firebase emulators:start --import=./emulator-data --export-on-exit

# Terminal 2: Vite dev server
npm run dev

# Terminal 3: Functions auto-rebuild
cd functions && npm run build:watch
```

The frontend detects `import.meta.env.DEV` and auto-connects to:
- Auth emulator: `localhost:9099`
- Firestore emulator: `localhost:8080`
- Functions emulator: `localhost:5001`

**Never run the dev frontend against production Firestore.** The auto-connect logic must stay.

## Seed data

```bash
npm run seed
```

Populates the emulator with:
- One user per role (admin, bartender, waiter) — credentials in `scripts/seed.ts`.
- Sample tables, products, recipes, ingredients.
- Optionally: one in-progress order to test the bartender view.

Run after every `emulators:start` if you didn't use `--import`.

## Branching & commits

- Feature branches: `feat/<short-name>`, `fix/<short-name>`, `refactor/<short-name>`.
- Conventional Commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`.
- There is **no** pre-commit hook: run `npm run lint` and `npm run build` (which is `tsc -b` + `vite build`) by hand before committing. A Husky hook was planned and never installed; for a single-author project the habit turned out to be enough, and a hook that is not there is better documented than pretended.
- Squash-merge PRs. Clean linear history makes `git bisect` work.
- **Commit at least once per hour of active work**, or whenever a logical unit is done.

## Deploy

```bash
# Build frontend
npm run build

# Build functions
cd functions && npm run build && cd ..

# Deploy everything (hosting + functions + rules + indexes)
firebase deploy

# Or deploy only what changed
firebase deploy --only hosting
firebase deploy --only functions
firebase deploy --only firestore:rules,firestore:indexes
```

Before every prod deploy: run the full test suite locally. Rules deploys cannot be rolled back through the console — only by deploying a previous version.

## Environment variables

- `.env.local` — for local Vite dev. Gitignored.
- `.env.example` — committed template showing required keys.
- Required keys: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
- For Cloud Functions: use `functions:config:set` or Secret Manager. Never commit secrets.