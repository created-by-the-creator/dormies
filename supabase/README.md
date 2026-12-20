# Supabase moderation and account retention setup

These features require deployment to the Supabase project used by the app. Moderation and automatic retention need the moderation migration, Edge Functions, and daily schedule. Foreground live updates also require the Realtime publication migration below.

## 1. Apply the database migration

The migration has already been applied in the Supabase SQL Editor if you ran the SQL from `202606060001_moderation_and_account_retention.sql` successfully. Otherwise, from the repository root, initialize the CLI config if this folder does not yet have `supabase/config.toml`, then link and apply it:

```powershell
supabase init
supabase link --project-ref <project-ref>
supabase db push
```

You only need to run `supabase init` once. The project reference is the ID in your Supabase project URL.

The migration creates the moderator allowlist, private report records, and account-activity tracking. It seeds activity from existing Supabase Auth sign-in dates so existing inactive accounts are included.

Apply `202612170001_realtime_household_updates.sql` as well. If you already ran the first migration manually, run only the Realtime migration in the SQL Editor. It adds household data and notification tables to the `supabase_realtime` publication so open app sessions receive changes without refreshing.

Realtime subscriptions update the app while it is open. Android background notifications use Firebase Cloud Messaging (FCM); complete the setup below to enable delivery while the app is backgrounded or closed.

## Board photo and video posts

Apply `202612190002_board_media.sql` before deploying the frontend update. The migration adds an optional media list to existing Board rows and configures the existing private `household-media` bucket for JPEG, PNG, WEBP, GIF, and MP4 uploads (100 MB server-enforced per file). Storage policies limit reads to household members and writes/deletes to each member's own household folder. Existing package and Lost & Found media continue to use the same bucket.

Board posts can include up to five attachments and 100 MB total. The app limits images to 15 MB each and checks that MP4 videos are at most one minute before upload. It shows previews, upload progress, signed previews for household members, and cleans up removed attachments when possible. Apply this migration before releasing the updated web or mobile clients so existing clients and older posts remain compatible.

## Helpies quick requests and emergency priority

Apply `202612190003_helpies_and_activity_notifications.sql` before deploying the Helpies update. Existing alerts default to emergency; new quick requests store `normal` or `emergency` urgency in the existing `emergency_alerts` table. Household members also receive one persisted in-app notification per request. Normal assistance uses the standard notification channel; emergency requests use high-priority Android delivery and a distinct `helpies_emergency.wav` sound channel. Device notification permissions, silent mode, Do Not Disturb, and operating-system controls remain authoritative.

Deploy the updated push sender after applying the migration:

```powershell
supabase functions deploy send-household-push
```

## Notification preferences and inbox controls

Apply `202612200001_notification_preferences.sql` before deploying the notification settings UI. It creates per-user preferences for Board, PackagePal, DueBuddy, Lost & Found, and Helpies, plus separate routine and emergency sound switches. Users can update only their own settings. New disabled-category inbox rows are suppressed at insert time, and the push sender also checks preferences before delivery. Existing inbox rows are retained; each user can mark individual notifications read or unread from the Notifications page, or mark all as read.

The Android app registers silent and sound-enabled channels for routine and emergency notifications. The phone's notification permissions, per-channel settings, silent mode, and Do Not Disturb can still override app sound preferences. After applying the migration, deploy the updated `send-household-push` function and rebuild/reinstall the Android app so the new channels are available.

## Board and Lost & Found comments

Apply `202612200002_household_comments.sql` before deploying the comments UI. It adds separate comment threads for Board posts and Lost & Found items, limits reads and writes to current household members, caps comments at 1,000 characters, cascades comment cleanup when a parent post/item is deleted, and publishes both tables to Supabase Realtime. The app loads a thread when opened and refreshes it as household members add comments.

Build and install the Android client to create the emergency notification channel with the included sound asset.

## Android background push notifications

The Android client registers its FCM token in `public.device_push_tokens`. Database triggers send Board posts, Helpies SOS alerts, and notification records through the `send-household-push` Edge Function. Helpies uses a high-priority notification channel; routine updates use the normal-sound channel. A Helpies lock-screen alert intentionally uses generic text and does not expose the SOS message.

1. Apply `202612170002_background_push_notifications.sql` and `202612170003_push_service_role_permissions.sql` in the Supabase SQL Editor (or with `supabase db push`). These migrations create the token table and triggers, then grant the push sender only the table access it needs. Until the secrets and function are configured, it logs a warning and leaves normal app writes unaffected.
2. In Firebase Console, create a service-account JSON key for the same Firebase project used by `android/app/google-services.json`. Ensure Firebase Cloud Messaging API is enabled and that the service account can send FCM messages.
3. Configure these Edge Function secrets in Supabase Dashboard > Edge Functions > Secrets:
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete service-account JSON contents.
   - `DORMIES_PUSH_SECRET`: a newly generated, long random secret.
   - `SUPABASE_SERVICE_ROLE_KEY`: the project's service-role key, required by the existing administrative Edge Functions and the push sender.

   Never commit the service-account JSON, put it in a `VITE_` variable, bundle it into Android, or send it in chat.
4. Store the exact same `DORMIES_PUSH_SECRET` in Supabase Vault. The project URL secret is already used by the inactive-account schedule; create it only if it is not already present:

   ```sql
   select vault.create_secret(
     'https://YOUR_PROJECT_REF.supabase.co',
     'dormies_project_url'
   );

   select vault.create_secret(
     'YOUR_DORMIES_PUSH_SECRET',
     'dormies_push_secret'
   );
   ```

   The push trigger sends only this dedicated secret to the Edge Function; it does not place the service-role key in the `pg_net` request queue.
5. Link the CLI to the same project and deploy the sender. The included `supabase/config.toml` disables gateway JWT verification only for this endpoint; the function itself requires the private `DORMIES_PUSH_SECRET` header.

   ```powershell
   supabase link --project-ref <project-ref>
   supabase functions deploy send-household-push
   ```

6. Rebuild and install the updated Android app so it can request notification permission and register the device token:

   ```powershell
   npm run android:sync
   Set-Location android
   .\gradlew.bat :app:assembleDebug
   ```

   The APK is written to `android\app\build\outputs\apk\debug\app-debug.apk`.
7. Test with two household accounts/devices. Sign in on both, allow Android notifications, background the recipient app (do not force-stop it), then create a Board post and a Helpies SOS from the other account. Confirm notification taps open the matching app page. Check Edge Function logs and `net._http_response` if delivery fails.

To generate a random secret locally in PowerShell without sending it anywhere:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$pushSecret = [Convert]::ToBase64String($bytes)
$pushSecret
```

Paste that value directly into the two Supabase secret stores above; do not share it. The Android push flow is not fully active until the migration is applied, the secret is configured in both Supabase Edge Function Secrets and Vault, the function is deployed, and users install the rebuilt app.

## DueBuddy bill reminders (3 days before due)

Every household member is notified once a bill enters its 3-day window. The reminders are server-side, so they work even when nobody has the app open:

1. Apply `202612190001_due_bill_reminders.sql` (in the SQL Editor or with `supabase db push`). It creates a deduplication table, the `notify_upcoming_bills()` function, and a `pg_cron` job named `dormies-due-bill-reminders` that runs daily at 07:00 Asia/Manila. The migration tries to enable `pg_cron` if needed and tolerates Supabase's `2BP01: dependent privileges exist` grant-script error; if the extension still ends up unavailable, it logs a notice instead of failing and the reminder function can be run manually.
2. If the job was not scheduled (check with the verification SQL below), enable `pg_cron` in the Supabase Dashboard (Database → Extensions). If that fails with `2BP01: dependent privileges exist`, toggle `pg_cron` off and on once in the Extensions screen to reset Supabase's internal grants, then re-run the migration's final scheduling block.
3. Redeploy the push sender so bill notification rows use the bill title/details and open DueBuddy when tapped:

   ```powershell
   supabase functions deploy send-household-push
   ```

The function finds every `Upcoming` bill due within the next three days, claims each bill/due-date pair in `bill_due_reminders`, and inserts one `notifications` row per `household_members` entry. Each row triggers the existing `send-household-push` pipeline, so a user receives an in-app notification and a push on every registered device. Claims are idempotent, so repeated or missed cron runs never create duplicate reminders; changing a bill's due date schedules a fresh reminder.

The app also schedules a local notification on the device when it is opened with a bill already inside the 3-day window. This covers devices where push notifications were not configured; it is a fallback, not a replacement for the cron job.

Verify a run manually with:

```sql
select public.notify_upcoming_bills();
select jobname, schedule from cron.job where jobname = 'dormies-due-bill-reminders';
select title, message, created_at from public.notifications where kind = 'bill' order by created_at desc limit 20;
```

## 2. Appoint moderators

Add only trusted Dormies moderator account UUIDs to `public.platform_moderators`, using the Supabase SQL editor or another trusted administrative connection:

```sql
insert into public.platform_moderators (user_id)
values ('<trusted-moderator-auth-user-uuid>')
on conflict (user_id) do nothing;
```

The allowlist is not writable by normal app users. Remove a row to revoke moderator access.

## 3. Deploy the Edge Functions

Configure the server-side service-role key, then deploy both functions:

```powershell
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="paste-the-legacy-service-role-JWT-here"
supabase functions deploy moderate-report
supabase functions deploy cleanup-inactive-accounts
```

Use the Supabase project's built-in `SUPABASE_URL` and `SUPABASE_ANON_KEY` Edge Function variables for user-token verification. The cleanup function expects the legacy `service_role` JWT because its endpoint verifies that token. Never put this key in `.env.local`, a mobile build, a `VITE_` variable, or a chat message.

## 4. Schedule inactive-account cleanup

In the Supabase Dashboard, enable the `pg_cron` and `pg_net` database extensions if they are not enabled. Then open the SQL Editor and run the following once, replacing the project reference and service-role key with your own values. This stores the key in Supabase Vault and schedules a daily run at 03:00 UTC:

```sql
select vault.create_secret(
  'https://YOUR_PROJECT_REF.supabase.co',
  'dormies_project_url'
);

select vault.create_secret(
  'YOUR_LEGACY_SERVICE_ROLE_JWT',
  'dormies_service_role_key'
);

select cron.schedule(
  'cleanup-inactive-accounts-daily',
  '0 3 * * *',
  $$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'dormies_project_url'
    ) || '/functions/v1/cleanup-inactive-accounts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'dormies_service_role_key'
      ),
      'Authorization', 'Bearer ' || (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'dormies_service_role_key'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
```

The service-role key is highly privileged. Vault protects it at rest, but database administrators may be able to inspect queued `pg_net` request headers. Only trusted project administrators should have database access. Do not schedule this endpoint with the app's public anon/publishable key.

To confirm the job exists, run:

```sql
select jobid, schedule
from cron.job
where jobname = 'cleanup-inactive-accounts-daily';
```

Check `cron.job_run_details` and the Edge Function logs after the first scheduled run. The job starts the HTTP request; the function logs show whether cleanup succeeded.

Cleanup anonymizes profile names and email, removes the account's notifications and uploaded media, scrubs report snapshots and reporter details tied to that account, and soft-deletes the Auth account. Shared household records remain and resolve to the anonymized “Former member” profile.

## 5. Verify deployment

Test reporting with two household accounts, confirm a non-moderator cannot read reports or invoke moderation actions, and verify an appointed moderator can review and enforce actions. Test the cleanup function with a non-production account before enabling the daily schedule.
