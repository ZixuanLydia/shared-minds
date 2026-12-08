# Deployment and maintenance

## Existing production site

- Website: https://memory-garden-chi.vercel.app/
- Vercel project: `memory-garden`
- Vercel project ID: `prj_Z8SOMFcMNCRwMued4RlqQASWKlsD`
- Vercel team ID: `team_H661ueSKREU4VBmwmHyj30hl`
- Intended production branch: `main`

The existing Vercel project is connected to `ZixuanLydia/memory-garden`. The Vercel GitHub App has access to this selected repository. Publish reviewed changes by pushing to `main`, then verify that Vercel's production deployment references the same commit and the canonical website serves the expected files. Keep the current domain and server environment. Routine updates use this Git workflow rather than uploading a separate local package.

Use the repository root as Vercel's root directory. Framework is **Other** (`null`), output directory is `public`, and no frontend install/build command is required. `vercel.json` includes the three Python functions under `api/ai/`; do not deploy only `public/` when AI generation is needed. Python is constrained to 3.12 by `pyproject.toml` and has no third-party runtime dependencies.

## Secrets and public configuration

`OPENAI_API_KEY` must remain a server-only sensitive Production environment variable in Vercel. Never add its value to GitHub, browser JavaScript, screenshots, or documentation. Optional server settings are `OPENAI_MODEL` and `MEMORY_ALLOWED_ORIGINS`. Retain the existing origin configuration and provider-side spending controls. Changing hosted environment variables requires a fresh deployment.

`public/memory-account-config.js` contains Firebase's public web application configuration. Those identifiers are expected in browser code and are not service-account credentials. Firestore rules enforce private, verified-owner access.

Do not commit `.env*`, `.vercel/`, `.firebase/`, Firebase CLI caches, service-account JSON, account tokens, private memories, local browser profiles, or runtime databases. The ignore files exclude common local-only material; review the staged file list before committing new files.

## Dedicated account backend

- Firebase project: `memory-garden-accounts-zx1208`
- Firestore database: `(default)`, Standard edition, `us-east4`
- Authentication: Google and email/password

The existing account backend is already provisioned. A Vercel deployment does not deploy Firebase rules or change account data. Do not reconfigure the backend merely to publish frontend edits.

The `firebase/` directory preserves the backend's source configuration. If a reviewed backend change is intended, use an owner-authenticated official Firebase CLI and select the explicit project:

```sh
firebase deploy --project memory-garden-accounts-zx1208 \
  --config firebase/firebase.json --only firestore:rules,firestore:indexes
```

Authentication provider configuration is stored separately in `firebase/auth.firebase.json`. Email actions currently use Firebase's default hosted handler. Custom domains must be added to the appropriate Firebase authorized-domain configuration before Google sign-in is expected to work there.

## Editing and checking a release

Edit the browser source directly in `public/`, and server behavior in `api/ai/` / `server/`. Keep local module and stylesheet references coherent when changing cache-version query strings. Retain asset notices and ensure every referenced file remains in the repository.

After a push and a successful Vercel deployment, check the canonical site, login and account return, existing memories, Sound, and the affected interaction. `/api/ai/status` reports a safe configuration status; funded generation requires an intentional test request and is not established by status alone. A static local preview does not run these API routes.
