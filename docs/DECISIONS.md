# Architecture Decision Log

Append-only log of significant architecture and design decisions. Each entry helps future-you (and the thesis defense) reconstruct **why** something is the way it is.

**Format**: one entry per decision, newest at the top. Keep entries short — a few sentences for context, the decision, and the alternatives rejected.

---

## Template

### YYYY-MM-DD — Short decision title
**Context**: what problem are we solving, what was the trigger.
**Decision**: what we chose.
**Alternatives considered**: what we rejected and why.
**Consequences**: tradeoffs we're accepting.

---

## 2026-MM-DD — Initial stack and architecture

**Context**: BSc thesis project, single-developer, hospitality POS with real-time sync between waiter and bartender views.

**Decision**: React 18 + Vite + TypeScript SPA, Firebase backend (Auth + Firestore + Cloud Functions + Hosting), single codebase with role-based routing, shadcn/ui + Tailwind for design system.

**Alternatives considered**:
- *Next.js*: rejected, no SSR/SEO benefit for an internal POS; adds complexity.
- *Two separate apps for waiter/bartender*: rejected, doubles deploy/config work, no real benefit over role-based routing in one app.
- *Realtime Database*: rejected, Firestore has stronger queries and transactions (critical for atomic stock deduction).
- *No Cloud Functions, client-side only*: rejected, security rules can't validate recipe-based stock decrements, and admin user creation requires the Admin SDK anyway.

**Consequences**: slightly more setup complexity from Cloud Functions, but defensible security model and atomic stock operations. Custom claims require token refresh after role changes.