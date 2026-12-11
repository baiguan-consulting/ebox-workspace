# Ebox repository package

This is a clean source snapshot of the existing Ebox workspace, not a rewrite
or a migration of user business data.

## Included

- Original application source, tests, dependencies lockfile and static assets.
- Synthetic samples, experience guides, project progress, architecture and QA history.
- `project-reference/`: the agreed Vietnam implementation roadmap, S1
  preparation package, product PRD, and technical implementation plan, copied
  without changing their original contents.

## Intentionally excluded

- Installed dependencies, build output and machine caches.
- Browser sessions, browser storage, old QA namespaces and generated run output.
- Generated analysis spreadsheets and their rendering intermediates.
- Credentials, environment files and actual employee personal data.

Historical QA documents reference local evidence paths that are not bundled.
They remain historical records, not claims that every referenced artifact is
available in this repository. Original source and version-history text is preserved.

## Local development

Use a current Node.js version compatible with the locked Vite dependencies.

```sh
npm ci
npm test
npm run build
npm run dev
```

The development URL is `http://127.0.0.1:4173/`. To inspect a production build,
run `npm run preview` after building, then visit `http://127.0.0.1:4174/`.

## Product boundaries

This remains a local synthetic-data prototype. There are no production accounts,
server-side authorization, real models, external messaging or payment execution.
The private repository is not a deployment and does not turn local role simulation
into production security. Read the original README, progress ledger and architecture
continuation guide before further development.
