# BSSC member dashboard authorization (staging only)

Keep Firebase invited email/password accounts, including the current password setup/reset system. Use the roster email as username. This phase grants no production access and does not provision or email members. Member accounts with no training enrollment (such as exemptions) still need an approved roster-to-account provisioning design independent of training status. Do not fabricate enrollments or migrate credentials.

The staged server module reuses provider-verified member identity, confirms the private enrollment binding, checks the current calendar-year roster for exactly one matching active email, and returns only the member role. Prospect/pending/inactive/suspended accounts, duplicates, missing roster and mismatched account identities fail closed. Authentication and authorization are distinct. No client role input is trusted. The staging feature flag defaults off and the module is intentionally not included in the existing Apps Script service build; no live data has been accessed. Seven synthetic tests pass with node --test setup/foundations-training/tests/club-member-dashboard-auth.test.cjs.

Before production: confirm roster year-transition policy and the active-status vocabulary, verify Firebase account binding and revocation with a test user, decide how to enroll currently unprovisioned active members, enforce permission checks on every private server read/write, and restrict responses to task-specific non-sensitive data. Retain separate existing admin Google authentication, with its account-specific module permissions; require MFA on admin accounts and verify admin, ordinary member, prospect, suspended, expired/revoked token and removed officer cases before connecting or changing admin identity. Do not expose board-only, financial or membership data in public GitHub files, static HTML, or unauthenticated endpoints. No invitations, password changes, role grants or live deployment have been performed.

## Dashboard UI and staged service routing
The proposed route `?portal=members` is available in source only; its feature flag defaults off, and it uses the existing MemberLogin and a separate server-side roster authorization call. The route never confers administrator access; legacy training routing and its original sign-in remain unchanged. Public resources and existing separately authenticated training are linked; profile, private resources and announcements are visibly unavailable pending verified server permissions. No production bundle or Apps Script deployment has been changed. The prototype UI must be built and tested, including real member, prospect, archived and administrator sessions, before enabling the feature flag. Members without training accounts require an independent verified enrolment path; never fabricate an LMS enrolment. Existing reset emails return to training until member dashboard routing is verified.

## Pilot rollout (no live changes)
Require an explicit server-managed pilot UID before opening the dashboard to an existing account. With feature enabled but no pilot UID, every account is denied. An independent explicit all-active rollout setting is required before other verified active users can enter. The current-year live roster schema was verified read-only. An account-coverage and duplicate-email audit was completed separately; no membership counts, identities or credentials are recorded here. Provisioning and ambiguity resolution remain separate; no bulk invites, role changes, or live data writes.


## Standalone portal account policy (staging only)

The existing restricted pilot remains deployed separately and is not affected. The future member access policy is isolated in `portal-member-access-policy.gs` with synthetic tests. It requires a provider-verified, non-revoked identity and a separate activated member account binding by unique UID and verified email, then checks the authoritative current-year roster for exactly one active record every time. It does not depend on Foundations enrollment, office title, or dues payment, and never grants admin access. Its default is closed. The existing restricted Apps Script deployment is not reachable by the club simply because they have a password; no access setting has been changed.

Before integrating: create a private account registry independent of LMS; verify the provider's token signature, issuer, audience, expiration, revocation, disabled status, and email ownership on the server. Bind eligible existing accounts only after verifying their provider UID and email ownership. Pending/new members must complete a secure, single-use invitation/verification flow; never fabricate LMS enrollments, publish lists, assign shared passwords, or grant access to ambiguous roster emails. Use a privately reviewed roster comparison to resolve duplicates and test the year transition. Standalone members must be able to sign in and reset passwords without routing through training enrollment. Select and verify a deployable authenticated backend for public member entry; test negative authorization with non-member and former officer accounts, preserving existing Google administrator authentication. No invitations or role grants occur in staging.

## Standalone verification adapter (staging, not deployed)

`portal-member-auth.gs` implements a read-only authorization guard for a future
separate member service. It uses the existing configured Firebase project and API key,
but does not call LMS member identity, enrollment lookup, password lifecycle, mail,
or administration. The exact ID token is submitted to Google's Identity Platform
`accounts:lookup` endpoint; malformed, wrong-project, expired, wrong-provider or
unverified tokens are rejected, even before the lookup. A successful provider
response must match UID/email, confirm email verification, show no disabled account,
and include a valid revocation boundary (`validSince`). The signed token's
`auth_time` must meet both the provider boundary and the private account boundary.
Provider errors deny access. Only password sign-in in the configured non-tenant
project is accepted.

The adapter requires ALL of these server-side settings:

- `BSSC_PORTAL_AUTH_MODE=pilot` (missing, closed, or members mode denies access).
- `BSSC_PORTAL_PILOT_UID`: exactly one approved Firebase UID, never a client input.
- Existing `LMS_FIREBASE_PROJECT` and `LMS_FIREBASE_API_KEY` values.
- `BSSC_PORTAL_ACCOUNT_BOOK_ID`: a private, administrator-controlled spreadsheet
  with a `Portal Accounts` sheet. Columns: `uid`, `email`, `status`,
  `setupComplete`, `emailOwnershipVerified`, `minimumAuthTime`.
  The two completion fields must be native booleans; the timestamp is a number
  in Unix seconds. Account status must be active. No passwords are stored here.

The registry is checked against the authoritative current-year roster in
`LMS_BOOK` (`TIME_ZONE`); all statuses are included to detect duplicate emails.
No registry or roster row is created or modified by this guard. Only a member-role
decision is returned, never another member's information or an admin grant.
Every protected operation must recheck authorization; no client role is trusted.

The adapter is intentionally not included in `build-service.py`, the already
deployed version 27, or any browser-accessible route. Existing Firebase sign-in
can issue the ID token, but the current training UI still calls its own enrollment
session. A new standalone UI transport and independently configured protected
service must be verified before connecting the adapter to the dashboard.
No live registry was created or populated. No existing password, account,
training record, invitation, admin setting, or production deployment was changed.
For live validation, use an approved isolated deployment and test account:
verify provider signature rejection, actual lookup response/revocation behavior,
email verification, registry binding, missing roster and negative role cases;
then verify standalone reset/setup routing before any broader rollout.
Synthetic tests mock Google and Sheets; they do not prove live configuration
or actual token signature validation. Provider docs:
https://docs.cloud.google.com/identity-platform/docs/use-rest-api
and https://firebase.google.com/docs/auth/admin/verify-id-tokens.

Run `node --test tests/portal-member-auth.test.cjs tests/portal-member-access-policy.test.cjs tests/club-member-dashboard-auth.test.cjs tests/member-dashboard-route.test.cjs`
from `setup/foundations-training`. GitHub staging CI runs these suites and builds
the existing pilot separately without deploying.

## Standalone dashboard service package

The isolated `node staged/build-portal.mjs` command builds
`staged/portal-build/Code.gs` and `appsscript.json` separately from the
existing training/pilot build. No deployment is performed. The existing
dashboard component accepts an optional session loader; its default is the
unchanged pilot RPC. The standalone UI uses Firebase email/password directly,
keeps its ID token only in memory, and calls only the separate
`portalMemberDashboardSession` RPC. It rechecks on dashboard load, focus and
once per minute, and clears its session on denial. Passwords are never sent
to the club backend. No reset or invitation emails are triggered; account-help
routing remains contact-only until a separate setup/reset flow is verified.
A reload or token expiry requires sign-in again during the pilot.

Deployment checklist (do not execute against the existing project):
1. Use a new, isolated Apps Script project owned by the club administrator.
2. Keep mode off while configuring existing Firebase project/key, a private
   owner-only registry (see the six-column schema above), and the authoritative
   roster ID in `BSSC_PORTAL_ROSTER_BOOK_ID`. Do not populate the registry from
   training enrollment or copy people's credentials. Verify the private sheet's
   sharing before writing; only bind the approved pilot after checking Firebase
   UID, verified email, existing completed password setup and revocation boundary.
3. Copy only the generated standalone package; verify permissions and restrict
   the pilot to one approved Firebase UID. Do not enable any new access in the
   existing v27 deployment or expose its administration/training calls.
4. Test provider and Apps Script integration with the pilot account, a denied
   account, and expired/revoked tokens. Confirm the response contains only the
   member's own display fields and that Drive permissions stay unchanged.
5. Confirm current-year rollover, standalone account recovery and mobile behavior
   before inviting any members. No club-wide setting is accepted by this adapter.

The private spreadsheet candidate was not populated and no live permissions,
accounts or Apps Script projects were changed. Synthetic tests cover the client
transport and isolated RPC, not real password validity or live provider behavior.

## Read-only runtime permission boundary

The separate standalone package now uses the Advanced Sheets v4 Values API
with `UNFORMATTED_VALUE`, preserving native booleans and numeric timestamps.
Its explicit manifest limits OAuth to `spreadsheets.readonly` and
`script.external_request`. It cannot write spreadsheets, send mail or alter
Firebase accounts through a Google account permission. The default-off
configuration and single-UID pilot remain unchanged. The Advanced Sheets service
must be enabled in the isolated project's manifest. Do not authorize a broad
read/write spreadsheet permission. The read-only scope still covers spreadsheets
accessible by the executing Google account; consent and real service verification
are required before any pilot use. Keep the private registry blank until the
pilot's actual password-provider token proves verified email ownership.

## Identity-only staging preflight

An explicitly enabled `preflight` mode is available solely for the owner-only
isolated project. The private account registry must be empty. The existing
password account must pass Firebase token verification, the configured single
pilot UID and a unique active current-year roster match. A successful test
returns only `pilotIdentityVerified: true`; it grants no role or dashboard data,
retains no token, and writes nothing. The owner may then bind only the verified
pilot in the private registry before switching to `pilot` mode. No roster or
training writes, invitations, password resets, or public deployment are allowed
by this flow. Return to `closed` if any check fails.

## Restricted standalone pilot — December 20, 2026

This checkpoint supersedes earlier "not deployed" statements for the isolated
standalone package only. The existing version 27 restricted pilot and training
and administration services are unchanged. The separate Apps Script project
uses deployment version 3, owner-only Google access and one explicitly
approved Firebase UID in its private account registry. The read-only scopes,
closed-mode denial, identity-only preflight, a valid existing password login,
invalid credentials, live active roster/profile/dues and a fresh unsigned
browser session were verified. No member-wide mode is enabled and no
invitations, password changes or other member activations occurred. The Drive
bylaws link was configured only in the isolated pilot; the document's sharing
was not modified. Confirm display after a fresh member login.

The separate deployment does not itself establish that an ordinary member can
reach it through the public .org website; owner-only Google access is a
deliberate pilot restriction. Before any wider exposure, prove the hosting and
server-side authorizer boundary, real non-pilot, disabled/revoked/expired
account cases, mobile devices, logout, recovery, and 2027 calendar-year
transition. Obtain explicit approval before changing deployment access or
activating additional identities.

## Offline rollout reconciliation

`portal-rollout-audit.mjs` is a pure dry-run helper. It requires a specified
roster year, all roster statuses and a complete trusted provider metadata
export. Inputs contain no passwords, hashes, tokens, refresh tokens or private
keys; never commit real exports to GitHub. For every active roster row it
records exactly one aggregate category: verified existing password, needs
password setup, new account, duplicate roster email (including inactive rows),
invalid roster email, conflicting provider UID/email, disabled account, or
unverified account email. Incomplete provider exports fail closed rather than
misclassifying existing accounts as new. Output contains no individual
identities, no eligibility grants, and no invitations. A verified existing
password is only a preparation category, not authorization; the private
registry and live roster checks remain required on every protected request.
The dry-run helper has six synthetic tests and is not deployed or called by
the pilot. Live account provisioning remains blocked pending explicit approval.
