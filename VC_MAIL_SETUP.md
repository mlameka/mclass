# MCLASS VC and Official Mail setup

The application code is committed, but the Supabase database and Edge Function must also be deployed before the VC login and Mail can work.

## 1. Apply the database setup

1. Open the MCLASS Supabase project.
2. Open **SQL Editor**.
3. Open `vc_mail_setup.sql` in this repository, copy the full SQL, paste it into SQL Editor and run it.
4. Confirm that it finishes without an error.

The SQL creates private Mail message and recipient tables. A message is visible only to its sender and the exact user IDs recorded as recipients. It also gives the VC read-only RLS access to the listed supervisory tables; it does not grant VC write access to marks, accounts, or other records.

## 2. Deploy the VC bootstrap function

From a trusted computer with the Supabase CLI linked to this project, run:

```sh
supabase functions deploy vc-account
```

The function source is `supabase/functions/vc-account/index.ts`. The repository's `supabase/config.toml` disables JWT verification for this one endpoint because the one-time bootstrap key is its authentication.

## 3. Set a private one-time bootstrap key

Generate a long random secret locally. Do not put it in GitHub, a public document, or a chat. Set it in the Supabase project:

```sh
supabase secrets set VC_BOOTSTRAP_KEY="PASTE-YOUR-PRIVATE-RANDOM-SECRET-HERE"
```

## 4. Create the VC account once

In Supabase Dashboard, open **Edge Functions → vc-account → Test** and send this JSON body, replacing the two example values privately:

```json
{
  "action": "bootstrap",
  "bootstrap_key": "YOUR_PRIVATE_BOOTSTRAP_SECRET",
  "password": "CHOOSE_A_PRIVATE_PASSWORD",
  "name": "Vice Chancellor"
}
```

A successful response confirms the fixed login ID **VC**. The password is the one you supplied in the private test request. The function refuses to create a duplicate VC account. After success, remove the bootstrap secret:

```sh
supabase secrets unset VC_BOOTSTRAP_KEY
```

The VC can then sign in at MCLASS using login ID `VC` and that password, and change it under **Settings**.

## 5. Mail

After the SQL and site deployment, the **Official Mail** tab is available to registered users. A sender with Main Admin or VC role can send to exact MCLASS login IDs / registration numbers separated by commas. Only those recipients can read the message. Other users see only messages addressed to them.

## Important

The GitHub commits do not themselves deploy Supabase SQL or Edge Functions. Do not share the bootstrap key or the VC password with anyone. If the SQL or function deployment has not been completed, the login and Mail backend will not yet be active.
