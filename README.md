# vibe-template

A React + TypeScript template powered by Vite, Tailwind CSS, and shadcn/ui components.

## Documentation

In-repo docs live in [`docs/`](docs/README.md) and are updated alongside
the features they describe:

- [Docs index](docs/README.md)
- [Backend — Firebase / Google Cloud](docs/firebase-backend.md)
- [Payroll Management](docs/payroll.md)
- [SOPs & Knowledge](docs/sops.md)
- [AI Assistant](docs/ai-assistant.md)
- [Integrations](docs/integrations.md)
- [Billing](docs/billing.md)
- [Landing Page](docs/landing.md)
- [Launch Checklist](docs/launch-checklist.md)

## Requirements

- Node.js 18+ (LTS recommended)
- npm

## Getting started

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

## Available scripts

- `npm run dev` - start Vite in development mode
- `npm run build` - create a production build
- `npm run build:dev` - create a development-mode build
- `npm run preview` - preview the production build locally
- `npm run lint` - run ESLint checks
- `npm run test` - run Vitest tests once
- `npm run test:watch` - run Vitest in watch mode

## Verification commands

Use these to verify repository health:

```bash
npm run lint
npm run test
npm run build
npx tsc --noEmit
```

## Lockfile policy

This repository does not track `package-lock.json`.
