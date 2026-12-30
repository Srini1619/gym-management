# GYM Management

Responsive public gym website, management dashboard, and member directory
built with React, Vite, Tailwind CSS, and Supabase.

## Run on Windows

1. Install Node.js 20.19+ or 22.12+.
2. Open this folder in VS Code.
3. Choose **Terminal → New Terminal** and run:

   ```powershell
   npm.cmd install
   npm.cmd run dev
   ```

4. Open the local URL printed by Vite, usually `http://localhost:5173`.

Use `npm.cmd` in PowerShell so you do not need to change the Windows script
execution policy.

## Connect Supabase

Member records are never replaced with demo data. Configure a Supabase project
before using the dashboard or member actions:

1. Create a Supabase project.
2. Copy `.env.example` to `.env.local`.
3. In the Supabase project settings, copy the project URL and the public
   anon/publishable key into `.env.local`:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
   ```

   Do not put a `service_role` key in a `VITE_` variable or frontend file.
   `.env.local` is ignored by Git.

4. In the Supabase SQL Editor, run
   `supabase/migrations/20261229000000_gym_management.sql`.
   Then run `supabase/migrations/20261230000000_attendance.sql` to enable the
   attendance register, monthly reports, and member history. Then run
   `supabase/migrations/20261230000001_membership_plans_payments.sql` to enable
   plans, payment records, receipts, and collection reports. Then run
   `supabase/migrations/20261230000002_member_portal_whatsapp.sql` to enable
   linked member accounts, member-only read policies, WhatsApp templates, and
   notification history. Then run
   `supabase/migrations/20261230000003_public_website_inquiries.sql` to enable
   public plan reads and the inquiry workflow. Then run
   `supabase/migrations/20261230000004_qr_self_registration_whatsapp.sql` to
   enable QR self-registration and registration WhatsApp messages. For a new
   project, apply
   `supabase/migrations/20261230000005_public_attendance_checkin.sql` after it
   to enable the public attendance kiosk. Then run
   `supabase/migrations/20261230000006_attendance_punch_in_out.sql` to add
   punch-in/out timestamps. Then run
   `supabase/migrations/20261230000007_numeric_member_roll_numbers.sql` to
   assign simple numeric roll numbers to new members. Then run
   `supabase/migrations/20261230000008_public_invoice.sql` to enable the
   read-only public invoice RPC. Then run
   `supabase/migrations/20261230000009_expiry_reminders.sql` to schedule daily
   expiry reminders. Finally, run
   `supabase/migrations/20261230000010_upi_join_requests.sql` to enable public
   UPI payment settings and admin-reviewed UPI enrollment claims. Apply all
   twelve migrations in timestamp order.
5. In **Authentication → Users**, create an administrator account. Then run
   this in the SQL Editor, replacing the email with that account's email:

   ```sql
   insert into public.gym_admins (user_id)
   select id from auth.users where email = 'admin@example.com'
   on conflict (user_id) do nothing;
   ```

6. Restart Vite and sign in with that administrator account.

The migrations enable Row Level Security. Signed-in users registered in
`public.gym_admins` can manage gym records; linked member accounts can only read
their own portal records. Roll numbers are assigned by a database sequence
with a unique constraint; new member numbers start at 100. Existing member
numbers are preserved. Membership status is calculated from its start and end
dates, not stored as a stale status field.
The fourth migration adds an optional auth-user link to members and grants
linked members read access only to their own profile, attendance, payment, and
plan records. It does not alter existing member, attendance, or payment rows.

## Implemented in this pass

- Supabase-backed dashboard member counts, pending membership fees, recent
  member records, and expiring memberships.
- Admin email/password sign-in and a database-backed admin access check.
- Member search by name, roll number, phone, or email.
- Member create, edit, and delete actions.
- Automatic unique roll numbers and plan-based end-date calculation.
- Supabase-backed plan durations and prices used by the member form.
- Payment ledger with partial payments, balances, collection reports, and receipts.
- Dashboard pending fees and revenue chart sourced from recorded payments.
- Expiry filters and membership renewals that start after the current end date.
- ExcelJS .xlsx exports for members, attendance, and payments.
- Validated, add-only member imports with automatic unique roll numbers.
- Active, expiring soon, expired, and upcoming membership states.
- Daily attendance, date search, monthly totals, and paginated member history.
- Database-enforced membership-date checks with audited admin overrides.
- Responsive member table and edit form, retaining the existing black-and-gold
  dashboard styling.
- Dark and gold browser scrollbars to match the dashboard theme.
- Public landing, About, live Membership Plans, Facilities, Contact, and
  registration sections in the existing black-and-gold visual system.
- Admin and member sign-in links that preserve role-based dashboard routing.
- Validated public contact and registration inquiries, admin review actions,
  and an approval flow through the existing member form.
- Mobile-first `/join` requests with live membership plans, a reference ID,
  optional contact details, preferred start date, and consent-gated WhatsApp
  confirmation. Cash submissions remain inquiries; UPI payment claims require
  admin verification before membership creation.
- `/join` Cash requests and amount-specific GPay / UPI QR payments. UPI UTRs are
  stored as pending claims and become members/payments only after an admin
  verifies the credit and approves enrollment.
- Admin UPI ID/payee settings and a pending UPI enrollment review queue under
  **Settings**. The review RPC creates the member and payment atomically and
  sends the invoice through `send-whatsapp` as a best-effort follow-up.
- Admin Registration QR preview, saved public HTTPS URL, PNG download, and a
  print-ready Black + Gold reception poster.
- WhatsApp welcome and invoice templates, plus scheduled membership-expiry
  reminders with server-side credentials and daily duplicate prevention.
- Anonymous daily attendance check-in through a restricted security-definer
  RPC; public clients cannot query member or attendance tables, change dates,
  or submit absent records.
- Admin check-in QR poster/download and a quick link to open the public kiosk.

The plans and payments migration is additive: it creates new plan/payment
objects and seeds the four standard plans at ₹0 because prices must be set by
the gym. It does not update or delete existing member or attendance records.
Run the migration once in the Supabase SQL Editor after the attendance
migration; then set each plan's price on **Membership Plans** before enrolling
members on that plan. If the base and attendance migrations are already
applied, run only `20261230000001_membership_plans_payments.sql`. Existing
paid member records are not turned into
historical revenue; only payments recorded in the new ledger appear in reports.

Expiry Management and Excel Reports use the existing member, attendance,
membership-plan, and payment tables; they do not require another SQL migration.
Excel imports validate every row before saving and add new members only. The
source roll number is checked for duplicates but Supabase assigns each imported
member a new unique roll number. Imported payment status starts as Pending;
payment transactions are not imported.

## Member portal and WhatsApp setup

If the first three migrations are already applied, run only
`supabase/migrations/20261230000002_member_portal_whatsapp.sql` in the Supabase
SQL Editor. It is additive and seeds the five default message templates without
changing existing member, attendance, or payment records.

Deploy the member portal invitation Edge Function with the Supabase CLI from
this project folder:

```powershell
supabase functions deploy invite-member-portal
```

In **Authentication → URL Configuration**, add the app URL you use locally
(for example `http://127.0.0.1:5173/`) to the allowed redirect URLs. Configure
the matching redirect URL as an Edge Function secret; use your production URL
after deployment:

```powershell
supabase secrets set MEMBER_PORTAL_REDIRECT_URL="http://127.0.0.1:5173/"
```

The admin can invite a member from the Members list. The member must have an
email address; Supabase sends the invitation email. After opening it, the
member is routed to the separate portal and can set a sign-in password there.
The app checks admin status first and otherwise checks for that user's linked
member record. Row-level security independently restricts member reads.

The deployed `send-whatsapp` function reads `WHATSAPP_TOKEN` and
`WHATSAPP_PHONE_NUMBER_ID` from Supabase Edge Function secrets and calls Graph
API v25.0. Set the secrets on the Supabase project; do not add them to Vite or
frontend code:

```powershell
supabase secrets set `
  WHATSAPP_TOKEN="YOUR_SERVER_SIDE_CLOUD_API_TOKEN" `
  WHATSAPP_PHONE_NUMBER_ID="YOUR_WHATSAPP_PHONE_NUMBER_ID"
```

Never put WhatsApp credentials, the Supabase service-role key, or other
privileged secrets in `.env.local`, a `VITE_` variable, or frontend code. The
Admin WhatsApp page, member approval flow, and payment recording flow invoke
the separately deployed `send-whatsapp` function with a digits-only phone,
`gym_invoice`, `en`, and ten invoice parameters. `/join` sends `gym_welcome` in
`en` with the member name and preferred plan. This checkout does not include
the deployed `send-whatsapp` function's source.
The legacy
`send-whatsapp-notification` and `send-registration-confirmation` functions
remain in the repository but are no longer invoked by the frontend.

## Public gym website

The public landing page is `/`. The **Admin login** and **Member login** links
open the existing sign-in screen at `/login`; authenticated users continue to
be routed to the existing Admin or Member Portal by their Supabase role.

After the member portal/WhatsApp and public website migrations are applied, run
`supabase/migrations/20261230000004_qr_self_registration_whatsapp.sql` in the
Supabase SQL Editor. This additive migration makes inquiry email optional,
adds preferred start date/emergency contact/WhatsApp-consent fields, adds an
admin-only saved public URL, and adds a deduplicated notification link and phone
rate limit. It does not update or delete existing member, attendance, payment,
or inquiry records.

The self-registration route is `/join`. Cash requests are saved to
`member_inquiries` with `payment_method = 'cash'`; anonymous visitors cannot
read inquiries or write directly to `members`. After saving a consented cash
request, the form invokes `send-whatsapp` with `gym_welcome`, language `en`, and
`[memberName, planName]`. WhatsApp errors do not prevent the request
confirmation. Admins can review cash requests under **Inquiries**.
**Approve & enroll** uses the existing member form, then requests the
`gym_invoice` WhatsApp template after the member and approval are saved.

For GPay / UPI, the public page reads the configured UPI ID and payee name,
generates a QR/deep link for the selected plan amount, and submits a 12-digit
UTR to the restricted `submit_upi_join_request` RPC. The RPC stores a pending
claim only; it does not expose member writes or treat a typed UTR as proof of
payment. In **Settings**, verify that the UTR matches a settled credit in the
gym's UPI account before choosing **Verify UTR & enroll**. That admin-only RPC
creates the member and paid UPI ledger entry in one transaction, then the app
attempts to send the `gym_invoice` WhatsApp template. A failed WhatsApp send
does not undo the verified enrollment.

Run
`supabase/migrations/20261230000010_upi_join_requests.sql` in the Supabase SQL
Editor after migrations `20261230000000` through `20261230000009`. The migration
extends the existing `gym_public_settings` table with public UPI ID/payee
fields, adds the cash payment method to inquiry records, and creates the
rate-limited UPI claim RPC and admin review RPC. Set UPI ID and payee name in
the Admin **Settings** page. Leave both fields blank to disable UPI; no payment
provider or settlement webhook is configured by this flow.

This checkout does not contain a `send-whatsapp` Edge Function source directory.
Deploy that function from its source project before expecting WhatsApp messages
to send. cash `/join` requests call it as a best-effort operation; a missing or
failing function does not undo the saved inquiry. The UPI invoice message is
attempted only after an admin verifies the UTR and enrolls the member.

The Edge Function source is maintained outside this checkout, so deploy code
changes from that source project. If the function returns HTTP 401, inspect its
response body or Supabase function logs; a Meta authentication error commonly
means `WHATSAPP_TOKEN` is missing, expired, or lacks WhatsApp messaging access.
Never place the token, service-role key, or other privileged secrets in
`.env.local`, a `VITE_` variable, or frontend code.

Public invoice links use `/invoice/<member-UUID>`. Run
`supabase/migrations/20261230000008_public_invoice.sql` in the Supabase SQL
Editor after the numeric roll-number migration. Its `get_public_invoice` RPC
returns one member's invoice fields and recent payments only; anonymous users
do not receive direct read access to the members, plans, or payments tables.
Treat the UUID URL as a shareable bearer link. The invoice page's **Download
PDF** button opens the browser print dialog.

## Scheduled membership expiry reminders

The `send-expiry-reminders` Edge Function sends the approved `gym_expiry`
WhatsApp template in language `en`, with these five body parameters:
`[memberName, planName, memberId, endDate, pendingDue]`. `memberId` is the
member's roll number. Pending due is calculated for the member's current plan
period from recorded payments. Members whose end date is today or earlier are
notified at most once per day; overdue memberships will receive another
reminder on a later day until renewed or updated.
The function requires a high-entropy `x-cron-secret` header and does not accept
browser or member requests.

1. Deploy the function from the project folder:

   ```powershell
   supabase functions deploy send-expiry-reminders --no-verify-jwt
   ```

2. Configure the WhatsApp credentials and a fresh, random cron secret in
   Supabase **Edge Function Secrets**. Use the same cron secret in the Vault
   step below. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to
   Edge Functions by Supabase.

   ```powershell
   supabase secrets set `
     WHATSAPP_TOKEN="YOUR_SERVER_SIDE_CLOUD_API_TOKEN" `
     WHATSAPP_PHONE_NUMBER_ID="YOUR_WHATSAPP_PHONE_NUMBER_ID" `
     EXPIRY_REMINDER_CRON_SECRET="YOUR_LONG_RANDOM_SECRET"
   ```

3. If Vault is not enabled yet, enable the Vault extension from
   **Database → Extensions**. Then, in the Supabase SQL Editor, create Vault
   secrets named `project_url` and
   `expiry_reminder_cron_secret`. The project URL is
   `https://<project-ref>.supabase.co`; the second value must exactly match
   `EXPIRY_REMINDER_CRON_SECRET`. For example:

   ```sql
   select vault.create_secret(
     'https://<project-ref>.supabase.co',
     'project_url'
   );
   select vault.create_secret(
     '<same-long-random-secret-as-the-edge-function>',
     'expiry_reminder_cron_secret'
   );
   ```

   Keep these values out of source control and frontend environment variables.
   The cron request uses only this limited-purpose secret, not the
   service-role key.

4. Run
   `supabase/migrations/20261230000009_expiry_reminders.sql` in the SQL Editor
   after migration `20261230000008_public_invoice.sql`. It enables `pg_cron`,
   `pg_net`, and Vault as needed, adds a unique daily notification-log index,
   and schedules the Edge Function for **03:30 UTC daily (09:00 IST)**. The
   function records sent, failed, and pending notifications in the Admin
   WhatsApp history. If WhatsApp credentials are missing, the attempt remains
   pending and is eligible again the following day.

The function sends Meta's template payload directly using
`WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`; Meta must have an approved
`gym_expiry` template with five matching body parameters in the order above.
The WhatsApp API version is set to Graph API `v25.0` in the Edge Function.

In **Admin → Registration QR**, save the deployed HTTPS site origin before
printing a production poster. The QR points to that origin plus `/join`; local
HTTP is accepted only for localhost development. Test the QR on a phone using
mobile data before displaying it.

## Public attendance check-in

After the previous migrations are applied, run
`supabase/migrations/20261230000005_public_attendance_checkin.sql` in the
Supabase SQL Editor. It creates the restricted `public_attendance_check_in`
RPC and an internal rate-limit table. It does not modify existing member or
attendance rows.

To enable punch-in/out, run
`supabase/migrations/20261230000006_attendance_punch_in_out.sql` after the
public check-in migration. It adds nullable `check_in_at` and `check_out_at`
timestamps and replaces the RPC without changing existing attendance rows.
The first scan punches in, the second punches out, and later scans show the
saved summary without overwriting it. The kiosk, admin attendance views, member
history, and Excel attendance report display times in India Standard Time and
calculate workout duration from the saved timestamps.

To switch new member roll numbers to simple numbers beginning at 100, run
`supabase/migrations/20261230000007_numeric_member_roll_numbers.sql` after the
punch-in/out migration. This changes only future number generation; existing
`GYM-` values, member UUIDs, attendance rows, and payment records are not
renumbered or rewritten. The check-in RPC continues to accept legacy `GYM-`
numbers while recognizing numeric rolls separately from 10-digit phone inputs.

The public kiosk route is `/check-in`. Members can enter a numeric roll number
(for example, `100`), a legacy `GYM-` roll number, or their registered phone
number. The database function verifies the member and
membership dates against the gym's current date in `Asia/Kolkata`. Public
clients receive only the check-in/out result and the member's name; they cannot
read member or attendance tables, choose another date, or mark anyone absent.
The function limits each identifier to five attempts per 15 minutes.

For immediate admin updates, enable `attendance_records` in the
`supabase_realtime` publication from the Supabase Dashboard under
**Database → Publications**. Attendance and Dashboard also refetch when their
tab regains focus and provide a manual **Refresh** control if Realtime is not
enabled. These client subscriptions use the existing authenticated RLS access;
no policy changes are required.

Admins can open **Attendance → Public check-in**, or use **Check-in QR** to
open, download, or print a QR poster. Save the deployed public HTTPS URL under
**Registration QR** first so the poster points to a URL accessible from the
reception tablet or members' phones. For an Internet-facing kiosk, add a
CAPTCHA and IP-based edge/CDN rate limiting; identifier throttling alone is not
a complete defense against automated guessing.

The site displays live plan names, durations, and prices. A plan priced at ₹0
is labeled **Ask at the gym**, not shown as a free offer. Gym address, contact
details, and opening hours are intentionally placeholders; replace them with
verified gym information in `src/pages/PublicWebsitePage.jsx` before launch.

## Checks

```powershell
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```
