# Notes

A personal notebook app built with React, TypeScript, Vite, and Supabase.
Step 1 provides the scaffold and Supabase client. See PROJECT_BRIEF.md for
later steps; login, database tables, note screens, and PWA are not built yet.

## Run locally

1. Install Node.js compatible with the engine requirements in package-lock.json.
2. Run `npm ci` (or `npm install` before a lockfile exists).
3. Copy `.env.example` to `.env`.
4. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase
   project settings. Use the browser-safe anon key, never a service-role key.
5. Run `npm run dev` and open the URL printed in the terminal.

Restart the dev server after changing `.env`. Without credentials the page
shows setup instructions. With credentials it shows “Supabase client configured.”
This confirms client initialization only; it does not test a backend connection.
VITE_ values are included in the browser bundle, so only browser-safe values belong there.
Local `.env` files are ignored by git; `.env.example` contains blank names only.

## Checks

- `npm run typecheck` — check TypeScript.
- `npm run lint` — lint with the scaffold's Oxlint configuration.
- `npm run build` — typecheck and produce a production build in `dist/`.
- `npm run preview` — serve the production build locally.

## Structure

- `src/main.tsx` — React entry point.
- `src/App.tsx` — scaffold status page; routes and auth gate come later.
- `src/lib/supabase.ts` — shared client, or null while credentials are missing.
- `src/styles/` — plain CSS.

Feature folders, migrations, and PWA icons will be added in the steps that use them.
