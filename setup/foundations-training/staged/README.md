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

## Staged account lifecycle and recovery — not deployed

The new standalone session state replaces the entire authorized dashboard
snapshot on the existing one-minute, focus, and visible-tab rechecks, coalesces
concurrent rechecks, clears data and the in-memory token on logout/denial,
and discards a restored browser-back-cache session. The existing v27 path
uses the original dashboard RPC. A simulated Eastern midnight test confirms
2026 to 2027 roster selection on the same valid identity, denies a missing,
inactive, or ambiguous new-year record, and refuses any response whose year
changes mid-request. No live roster change is needed.

The separate recovery module is intentionally dormant. In addition to the
single-account pilot settings, it requires BOTH
`BSSC_PORTAL_RECOVERY_MODE=pilot-enabled` and
`BSSC_PORTAL_RECOVERY_RETURN_URL=https://boneshakerssocialclub.org/member-standalone-pilot/`.
The client shows recovery only when explicitly enabled on the server; the
server rechecks the private UID/email binding and current roster status
before issuing a provider-managed PASSWORD_RESET request. A script-wide
lock and persistent ten-minute cooldown limit pilot email requests. It
returns the same message for all outcomes, ignores caller-selected URLs and
action types, and does not accept a new password or reset code. Firebase
handles the reset and the existing password remains unchanged until the
owner actually completes that provider flow. Because credentials are shared
with Foundations, completion affects both sign-ins. This does not implement
or enable other account creation or reset endpoints. The existing provider's
email action handler, allowed return domain and email enumeration protection
need independent read-only review before enabling any real recovery test.
Keep recovery off until the isolated .org pilot return route exists, is
verified, and the owner approves a single addressed recovery test; do not
change the shared Firebase configuration to make this work without a
compatibility review. The web UI gate does not independently secure the
provider's own public API; provider abuse protection is a separate control.

`portal-onboarding-plan.mjs` is a pure private dry-run decision helper for
new accounts, incomplete setup, email verification and existing password
binding. It requires complete exports, a unique active current-year roster
email across all statuses, unique non-disabled provider identity, a
non-conflicting registry, and explicit individual approval. An existing
password binding requires fresh provider-verified identity evidence,
not course participation or an entered UID. Outputs are review steps, not
authorization; there are no provider writes, grants, or messages. New
account creation and mail delivery remain deliberate future administrative
operations; do not add public signup, temporary/shared passwords, copied
credentials, or fabricated enrollment. No live exports or identifiers go
into this repository.

Provider reference:
https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/sendOobCode
https://firebase.google.com/docs/auth/custom-email-handler/
https://firebase.google.com/docs/auth/web/passing-state-in-email-actions
https://docs.cloud.google.com/identity-platform/docs/admin/email-enumeration-protection

Release gates: GitHub checks, restricted owner-only deployment review,
fresh login/logout and new browser tab checks on the isolated service,
real authorized test-account rejection/revocation evidence without
touching member records, physical-device checks, provider-managed recovery
test after explicit approval, reconciliation of duplicate roster records,
and separate approval for changing the public member entrance. Do not change
the version 27 deployment, administration, training or production sharing.

## Owner-only live security diagnostics (editor only)

`portal-owner-diagnostics.gs` is deliberately excluded from both deployable
bundles. The owner may install it temporarily as a separate Apps Script HEAD
file in the isolated project and run `portalOwnerSecurityDiagnostics_` in
the editor while pilot mode is active and recovery is explicitly closed.
It performs read-only checks of the single approved registry binding, unique
active pilot roster matches in the current and following year, missing/expired/
wrong-project tokens, and actual Firebase rejection of a deliberately synthetic
signature. It checks the normal server response contains no private fields
after denial. Results are booleans only; no member data, tokens, provider
response bodies, credentials or private configuration are logged. No account,
property, sheet, mail or deployment mutations are made by the diagnostic.
Remove its temporary HEAD file after testing; do not deploy it. This does
not establish email ownership of any other member, and it does not replace
a real non-pilot valid-identity rejection test or member-controlled verification.

## Disposable verified non-member test (editor only)

`portal-disposable-test.gs` is excluded from both deployment packages. It
requires separate explicit owner approval for a single, unused, owner-controlled
email address and one test verification message. Verify absence in the complete
Firebase list before running, and never use an existing member's identity.
The helper demands one approved pilot binding, unchanged pilot mode and closed
recovery, and confirms the test email is absent from both current and next-year
rosters (all statuses). It generates a random disposable password in execution
memory and creates only that test identity, verifies unverified-token denial,
and sends one provider-managed verification message. It places only that
temporary test refresh token and UID in script cache with a 15-minute expiry;
no passwords, tokens, actual test email or UID are committed or logged.
After the owner-controlled verification email is confirmed, refresh the
token and verify the real provider identity before testing the normal member
endpoint. The valid verified non-pilot identity must receive no private data.
Delete only the fresh test account after a provider lookup matches its exact
UID/email, remove cached state and the temporary HEAD file, and verify the
provider list returns to baseline. On inconclusive cleanup, use the owner
console to remove only the confirmed disposable UID. No member activation,
roster/registry writes, invitation or deployment. This is a test-account
verification message, not a club invitation. Existing member passwords and
the shared Firebase configuration remain unchanged. Do not run at scale.

## Prelaunch account readiness and acceptance

The complete provider *inventory* and the completeness of individual identity
evidence are different. In the private offline audit and onboarding helpers,
explicit `emailVerified: null` represents unavailable verification metadata;
false means known unverified and true means authoritative verified evidence.
Unknown is counted separately, never as verified, never as a missing account.
Omitted/malformed metadata still fails closed. An existing password account
with unknown verification is directed to evidence review, even if planning
approval is present. A private active binding with unknown provider evidence
is inconsistent and blocked. This change is planning-only; it does not change
live authorization or any build. All roster statuses must be included, and
complete provider/registry inventories must be obtained from authoritative
sources. No actual identity exports are committed.

### Acceptance and controlled enrollment runbook (no execution)

1. **Reconcile ambiguity privately.** For each duplicate normalized email,
   check all roster statuses, existing Firebase account and private binding.
   Confirm each person's distinct email and ownership with the roster steward
   and member; do not infer which person owns a shared address. Leave both
   blocked until corrected in the authoritative roster, then rerun the audit.
   Preserve training/user identifiers and current Firebase passwords; do not
   merge accounts or auto-edit either record.
2. **Existing passwords:** obtain authoritative verified-email evidence and a
   fresh real provider login for the member's unique UID/email. Do not request
   passwords or verification codes from members. Prior enrollment, dues,
   provider-enabled status and matching email alone do not prove ownership.
3. **Password setup/new identity:** review each unique active roster row
   against complete provider/registry inventory. Prepare only; no account
   creation, reset/verification message, or grant before separate approval.
   Any future provider-managed setup must be individually scoped and reviewed,
   with fresh identity proof before binding. Never set temporary shared
   passwords or let a member self-assign a role.
4. **Mail delivery:** one test verification message landed in Spam despite
   SPF and DKIM passes. DMARC was not reported in the returned authentication
   results; no root cause is established. No changes to DNS or the shared
   provider templates. For a future approved sender change, review club-branded
   sender/domain and display name, validate exact provider-issued TXT/CNAME
   values, preserve existing mail/MX and SPF configuration, and review all
   Foundations reset/verification flows. Keep the current provider-hosted
   action handler; do not replace the project-wide action URL as part of a
   deliverability fix. Verify the intended return URL for each flow. Retest
   inbox placement, authentication results, completion and expired/used-link
   handling with authorized owner-controlled accounts before sending to
   members. Never log action links, reset codes or recipient identities.
   References: https://firebase.google.com/docs/auth/email-custom-domain
   and https://support.google.com/mail/answer/81126 .
5. **Physical device acceptance:** on real iPhone Safari and Android Chrome,
   open only the restricted pilot. Verify sign-in, responsive navigation,
   own membership/dues, authorized resource links, home-screen icon, sign-out,
   browser back/forward, reload and session denial. Check tablet and desktop
   too. Record device/browser version, date, pass/fail and any issue without
   credentials or member data. Simulated viewports are not physical-device
   evidence. Do not alter Google/Drive access to make a link work.
6. **Release gate:** keep owner-only Apps Script access, single-pilot registry,
   recovery closed, regular member entrance unchanged and PR draft until
   separate explicit approval. Before broader use, select and test public
   transport that does not require a club Google account while preserving
   server-side authorization; perform independent security review of the
   additional-member policy (the current adapter deliberately denies
   multi-member mode). Validate rollback and access revocation. Do not merge,
   deploy, email or change sharing on the basis of this runbook. A future
   small approved cohort and subsequent wider launch require separate
   approvals; account readiness never implies permission to launch.

## Bounded cohort authorization — staging only

The prior owner-only deployment remains unchanged. This checkpoint implements
a bounded future test cohort in the *standalone staging source*, not in deployed
version 4 or the existing version 27. The unbounded `members` mode now fails
closed in both standalone policy and adapter. No claim that club-wide access
has been implemented or validated.

A separately approved, isolated cohort test would require ALL of the following
owner-managed settings (never provided by the browser):

- `BSSC_PORTAL_AUTH_MODE=cohort`
- Existing single owner pilot UID plus `BSSC_PORTAL_COHORT_UIDS`: JSON array of
  two to five distinct Firebase UIDs, including that owner UID. No wildcards.
- `BSSC_PORTAL_COHORT_APPROVED_AT` and `BSSC_PORTAL_COHORT_UNTIL`: explicit
  Unix-second start and end of an approval window at most seven days long;
  start must not be in the future and end must be strictly after current time.
- `BSSC_PORTAL_RECOVERY_MODE=closed`; recovery and preflight are not available
  in cohort mode. Missing, invalid or oversized settings deny access.

Before any cohort configuration is applied, each selected UID must have its
own uniquely matched active roster record, completed and verified provider
identity, and separately owner-approved private registry binding. A valid
token, roster match, training enrollment, or an allowlisted UID alone cannot
authorize access. The list is never included in client HTML or returned by
an endpoint. No client UID/email/role selector is trusted. Each response
rechecks its settings and authorization; removal, expiry or closure during
profile reads discards the private response. Closing the mode immediately
denies new requests; already displayed client snapshots are governed by the
existing focus/visibility/60-second revalidation, not an instant remote wipe.

The staging test suite uses a mock provider and synthetic owner, cohort and
excluded identities to prove profile isolation, ignored client claims,
read denial, malformed/overlong configuration, revocation, duplicate bindings,
removal, window expiry, mid-request closure, and no recovery. It does not
prove Google hosting behavior or a real second member's email ownership.

### Hosting boundary before any approved test

The existing owner-only Apps Script hosting is a deliberate restriction.
To exercise Firebase as the sole member credential, first review a *separate*
anonymous-access transport with no live club data, using only synthetic
fixtures and separately approved disposable identities. The current Apps
Script web app performs server-side reads under the deploying account; if
using that model for a broader service, limit the execution identity to
dedicated approved data and verify public RPC boundaries, quotas, abuse
handling, provider failures, logout and revocation. Apps Script underscore
helpers are not callable through google.script.run; verify only the intended
public endpoints are reachable and that even direct calls fail closed.
Do not change deployment access, sharing, DNS, provider settings, real test
identities or public navigation during this staging phase. Review:
https://developers.google.com/apps-script/guides/web and
https://developers.google.com/apps-script/guides/html/communication .

## Live synthetic hosting compatibility evidence — December 20, 2026

The disposable `portal-synthetic-transport-probe.gs` source is kept for
reproducibility only. It must never be included in either application build
or copied into the real member service. It contains fixed synthetic decisions,
no Firebase configuration, credentials, roster, Sheets, mail, or club data.
No Google/Firebase account was created or invited.

A separate club-owned Apps Script project was briefly deployed as a web app
with access set to Anyone and execution as the deployment owner, using only
this synthetic source. An independent browser opened the live endpoint without
a club Google sign-in interaction; the server-side HTML-service RPC returned
the expected denied, allowed-as-member-only, and incorrect-evidence-denied
responses. The connected browser initially encountered a Drive error on its
multi-account redirect; the independent browser followed the workspace
canonical domain URL and passed all three checks. Future acceptance must
verify the exact .org handoff URL in both signed-out and multi-account
browsers; do not assume all URL aliases are equivalent.

The single synthetic deployment was archived immediately after the test,
and the independent browser reload then returned Page Not Found, confirming
the temporary URL was no longer serving the test. The private synthetic
project may remain as an audit record, with no active working public endpoint.
No existing deployment, production permission, provider, member record,
account, recovery setting, or public navigation was changed.

This provides actual hosting-transport compatibility evidence, not a live
Firebase member login or production readiness attestation. Before making any
member data accessible through an anonymous transport, independently review
the restricted runtime's public entry points, execution-account scopes and
resource access, abuse limits, and end-to-end identity isolation. Test an
approved owner-only real login without a club Google sign-in in a separately
approved isolated environment; leave the existing owner-only version 4
and version 27 unchanged.

The test suite checks that this synthetic probe cannot enter either build
and enumerates the intended public standalone function declarations
(`doGet`, `portalMemberDashboardSession`, `portalMemberRequestRecovery`);
only those public calls are intended. This source-level regression check is
not a substitute for live provider and hosting security review.

## Shared-email exception and sign-in identifier

An owner-confirmed shared-email household is an account-readiness exception,
not authorization to combine identities or alter either membership record.
Preserve both roster rows and all training history. Leave the duplicate
address blocked from automatic provisioning, password setup, and private
portal binding; proceed with independent dry-run reviews for other uniquely
matched active accounts. Do not remove or change an address just to make
a batch look ready. A future separately verified distinct account identity
is required before granting each person individual access.

Use the member's individual roster email as the actual Firebase sign-in
username. First-initial/last-name formats may be display labels, never
authentication selectors or recovery destinations. Name collisions, changing
names and shared emails must not be resolved by guessing, joining accounts,
or adding a public name-to-email lookup. The standalone client rejects
non-email identifiers before contacting Firebase, preserves the supplied
password, and retains the existing generic error response. Existing
member passwords and Foundations sign-in are unchanged.

Planning and synthetic tests verify that a duplicate email cannot prevent
independent account review for other unique members and that equal display
labels never influence the identity decision. No aliases, invitations,
accounts, registry changes, or additional access grants are created.

## Member resource dashboard and branding — staging only

The separate standalone sign-in uses the current .org club crest and Bikes for Tykes logo, dark theme, and general club wording. The authenticated dashboard uses the member's first name and Eastern-time greeting. The nine requested destinations are represented by a fixed server-side allowlist, grouped as documents and forms. For each key in portalApprovedResources_, the owner must privately set BSSC_MEMBER_RESOURCE_<KEY>_URL and BSSC_MEMBER_RESOURCE_<KEY>_VERIFIED=true only after verifying the exact destination, access restrictions, role entitlement, and form submission/receipt handling. Do not commit production URLs, publish internal files, broaden Google Drive or Apps Script access, or point to the retired .com navigation. The existing restricted pilot bylaws fallback remains intact. Missing or unverified destinations are omitted; no client can assign a resource or override policy. Tests exercise nine synthetic destinations, an unauthorized session, and unsafe links. No deployment or real resource submission is performed by these tests.


## Member dashboard redesign, profile request and renewal cycle (staging)
The standalone UI uses the shared red/black/white member-home component, with
a sidebar and responsive menu, personal status and digital ID, approved
resources and a distinct annual renewal display. Private sources for
attendance, directory, recognition, votes, member perks and gallery are not
wired; those modules state their availability rather than fabricate data.
No card QR code/verification endpoint is claimed.
Set private owner-managed BSSC_MEMBER_PROFILE_ENABLED=true only in an approved
isolated deployment to enable the new own-record fields and renewal display.
The roster authorization year remains the current Eastern calendar year;
renewal display advances at the first Tuesday of November and reads the
specific next-year row, never using past dues as proof. Current office can be
set from a separately verified officer assignment as
BSSC_MEMBER_CURRENT_OFFICE_<UID>={"year":"2026","title":"President"} (example
syntax only; update year/title from actual appointment, never commit UIDs).
Membership type remains a distinct roster field even if historical.
Enable BSSC_MEMBER_PROFILE_REQUESTS_ENABLED=true only after the administrator
has agreed to privately review requests. Each verified member can submit only
phone/address/city/state/ZIP/road-name/membership-type corrections; original
roster values stay unchanged. One outstanding request per UID is stored in
private script properties by the locked server-side endpoint. The private
project's authorized editors can inspect portalAdminPendingProfileRequests_()
and independently reconcile an approved correction with the roster. No email
delivery, management-portal queue view, or automated roster write is enabled
yet. Do not publish or expose the private request store. The existing
read-only spreadsheet scope, member-only role, owner/cohort gates, and
Foundations/admin connections remain unchanged. The new RPC requires a
verified own-member session and owner feature flags. Before live use,
establish queue ownership, retention, administrator review and resolution,
real login/device acceptance, and verify all roster headers.
The editor-only portalAdminResolveProfileRequest_(uid,id,decision) helper
records an Approved outcome only after the existing administrator workflow
has already applied and verified the exact proposed changes in the roster.
Rejected requests leave the roster untouched. Closing the pending item
makes a new request possible; the member receives the latest review status.
This helper is not an authenticated administrator dashboard integration.

Roster header verification confirms that both annual sheets use Director
Position separately from Membership Type. The dashboard now prefers that
verified current-year position over the optional UID-specific fallback.
Dues mapping recognizes Yes, Exempt and 1/2 in addition to unpaid/missing;
a waived balance is not portrayed as a cash payment. No real roster values
or member identifiers were added to the repository.


Responsive login and member dashboard pass: desktop login panel is explicitly
560px maximum (overriding the shared training stylesheet's 480px max-width),
with larger crest/artwork, 16px inputs and a local Show/Hide password control.
Password visibility resets on submit, sign-out, recovery and page restoration.
The dashboard uses a scrollable touch drawer on tablets/phones, 44px+ controls,
single-column profile/resources and more compact card/header layouts. Tests
exercise ten desktop/tablet/mobile orientations with synthetic credentials and
no backend traffic. No changes to the standalone authentication endpoint,
account gates, Foundations styling or administration portal.
