# Flow-sync — in-repo documentation

Documentation that lives **with the code** and is updated in the same
commit as the work it describes. Product planning documents (audit,
requirements, flow map, design system, stack decisions) live in the
project planning folder outside this repo.

| Document | What it covers |
|---|---|
| [firebase-backend.md](firebase-backend.md) | The Google Cloud / Firebase backend: Firestore collection model, security model, Cloud Functions, local development (Phase 2 foundation). |
| [payroll.md](payroll.md) | Payroll Management (Phase 4g): data model, compute rules, run lifecycle (draft → finalised → paid), repository API, security, how admins and employees use it, known limits. |
| [sops.md](sops.md) | SOPs & Knowledge (Phase 4h): data model, authoring convention and reading view, versioning, repository API, sharing, security, known limits. |
| [ai-assistant.md](ai-assistant.md) | AI Assistant (Phase 4i): the two engine modes (Cloud Function model vs data-grounded demo responder), what the responder can answer, the payroll permission boundary, actions, data model, known limits. |
| [integrations.md](integrations.md) | Integrations (Phase 4j): the 7-provider catalogue, the honest status model (configured vs verified), real connection checks, outgoing webhooks + REST API keys (hash-only secrets), the Resend email state, known limits. |
| [billing.md](billing.md) | Billing (Phase 4k): the canonical plan catalogue (one price list), subscription + invoice data model, repository API, invoice generation/numbering, usage computation, the demo payment honesty model (no charge ever occurs), the Stripe relationship, security, known limits. |
| [landing.md](landing.md) | Landing Page (Phase 4k): the public page at `/`, routing and app entry points, content rules (only real features, no fabricated stats/testimonials, pricing always from `db.billing.plans` records), design-system notes, known limits. |
| [launch-checklist.md](launch-checklist.md) | Launch Checklist (Phase 5): everything needed to go live — Firebase project + keys, backend/rules/functions deployment, Cloud Functions secrets, Stripe for real charges, the scoped real-auth go-live, product-name decision, Vercel hosting, Resend email, and pre-launch hardening — each item marked [Asad] or [Engineering]. |

New module docs are added here as their phases land — one MD file per
module, named after the module (e.g. `payroll.md`), and linked from the
table above and from the repo [README](../README.md#documentation).


- [Version synchronization](version-sync.md): main/local integration and retained features.
