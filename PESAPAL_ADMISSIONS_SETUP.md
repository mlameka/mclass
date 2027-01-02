# MCLASS Pesapal admissions checkout setup

The `admissions-pesapal` Supabase Edge Function is deployed and defaults to the Pesapal sandbox. It creates a Pesapal hosted checkout for an existing MCLASS PRN and processes Pesapal IPN callbacks. It does **not** mark an admissions fee paid automatically: Pesapal's transaction status, amount, currency and merchant reference are checked, then the payment is placed in the Bursar's MCLASS verification queue.

## Configure secrets in Supabase

In the Supabase Dashboard for project `qkjkerajyxgasuntmzoo`, open **Edge Functions → Secrets** and add:

- `PESAPAL_CONSUMER_KEY` — the merchant consumer key.
- `PESAPAL_CONSUMER_SECRET` — the merchant consumer secret.
- `PESAPAL_BASE_URL` — for sandbox use `https://cybqa.pesapal.com/pesapalv3`; use Pesapal's live API base only after sandbox acceptance and live merchant onboarding.
- `PESAPAL_CALLBACK_URL` — `https://mlameka.github.io/mclass/applicant.html` (change if the applicant portal is hosted elsewhere).
- `PESAPAL_IPN_URL` — optional; defaults to `https://qkjkerajyxgasuntmzoo.supabase.co/functions/v1/admissions-pesapal?action=ipn`.

Never put consumer credentials in GitHub, HTML, or browser JavaScript. Use Pesapal-issued merchant credentials; do not use the shared demo credentials for real applicants.

## Test before going live

1. Obtain the Uganda sandbox credentials from Pesapal.
2. Set the secrets above, leaving the sandbox API base.
3. Open the applicant portal, create a test application, and generate its application-fee PRN.
4. Select **Pay online with Pesapal**. Complete a sandbox payment.
5. Confirm the Pesapal IPN is received and the MCLASS payment becomes `awaiting_verification`.
6. Sign in as the Bursar and verify that the PRN appears with its provider confirmation. Approve it only after reconciling the provider transaction.
7. Confirm the applicant notification and that Admissions can now see the fully paid application.
8. Repeat with a pending/failed payment and confirm it does not unlock Admissions review.

## Important boundaries

- A browser redirect is not proof of payment. The function verifies the transaction status server-to-server before recording provider confirmation.
- The Bursar remains the final MCLASS approval point.
- Manual bank/mobile-money PRN reporting remains available as a fallback.
- Live payments must not be enabled until Pesapal merchant onboarding, live credentials, settlement account, and sandbox tests are complete.
