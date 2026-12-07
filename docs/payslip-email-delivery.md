# Paid payslip email

## Payroll workflow
1. In **Pay Profiles**, the listed employee email is a read-only directory reference. The trusted destination for real email is the verified sign-in email of the employee tied to that paid payslip. Payroll does not accept a per-slip address override.
2. **Finalise** issues the payslip without emailing it. Record the external payment with **Mark paid** or **Mark all paid**. Neither button transfers funds.
3. With hosted delivery enabled, eligible employees get a generic email with a link to their own exact payslip. The email has no attachment, salary amount, employee name, or access token. The employee must authenticate to view the slip. The link does not give a colleague or admin automatic access.
4. The Payroll Run employee row shows the latest email state on reopening or reloading. **Accepted by email provider** does not mean delivered. **Email needs review** does not affect payment records. A delayed/uncertain request is not sent again automatically.

## Demo versus real delivery

The GitHub Pages build uses browser-local demo data. It labels the workflow **Email preview only · no email sent**. The demo is not connected to real accounts and does not call Resend.

The Pages demo release does not include or deploy a hosted email trigger. A separate implementation is prepared for a hosted review, with delivery off by default. Keep delivery disabled while the hosted sign-in page is a placeholder. Before enabling:

- Ship and validate real Firebase sign-in and account email verification. Test opening the exact payslip link from a signed-out browser, completing sign-in, and returning to the original slip. Test that the correct workspace, account, and paid slip are required.
- Configure a trusted HTTPS app base URL (`PAYSLIP_EMAIL_APP_URL`), including any deployment path. Verify that the hosted site can serve `/payroll` with query parameters on a fresh browser request. Do not use the GitHub Pages demo URL.
- Configure `PAYSLIP_EMAIL_FROM` from the verified Resend sender domain and bind the deployment's existing `RESEND_API_KEY` secret. Confirm Resend domain verification before enabling. Keep production delivery off during tests and use a stub transport or provider-safe sandbox recipients.
- Deploy compatible Firestore rules and the Cloud Function. The function matches one active workspace member to the same verified and enabled Auth user, paid payroll item and exact finalized monthly run. The Firestore reservation and stable provider idempotency key prevent duplicate sends for a single paid slip.

A provider error or timeout is recorded for authorized operations review. It never undoes the payroll record. The function does not resend historical or already-paid slips upon configuration or deployment. Provider delivery/bounce webhooks, resending, and downloading a PDF from the email are not part of this release.
