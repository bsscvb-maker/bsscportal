# OneRoad Phase 1 access rules — emulator-only candidate

This is **not** the production Firestore ruleset. The real, empty database stays
locked with the existing deny-all rules. The emulator uses a fake `demo-oneroad`
project and synthetic identities; it has no live Firebase resources.

## Candidate boundaries

- The verified Firebase UID, an explicitly enabled server-owned roster grant,
  and an unexpired access period are required. Roster renewals, date boundaries,
  suspensions, revocations and the verified membership identifier must be mapped
  from the actual authority before a grant can be provisioned. No client may
  create, inspect or edit grants.
- Private member record: verified owner only, or a verified administrator with
  the explicit membership-read permission. No client official-roster writes.
  No unspecified role or arbitrary client custom claim implies permission.
- Club-visible member directory: separate vetted projection, not a private
  roster copy. The trusted writer must validate allowlisted fields before import.
- Garage: active members can read all voluntarily uploaded vehicles; only the
  owner can create/edit/remove their own. No private option. Ownership, creation
  timestamp and allowed data fields cannot be bypassed. VIN and media/photo
  references need separately verified field and storage authorization rules
  before being enabled. Existing garage and photo functionality stay unchanged.
- Finance, banking, audit, communications, training, documents, payment, and
  every other collection remain denied pending their own acceptance tests.
  Firebase Admin SDK / IAM bypass client rules and must be separately limited.

## Testing

Use the Firebase Local Emulator Suite with the demo project, never with the
actual BSSC project: the tests refuse any other host.

```sh
npx firebase emulators:exec --only firestore --project demo-oneroad --config migration/oneroad/rules/firebase.json "node migration/oneroad/rules/rules.test.mjs"
```

The first real data batch is not authorized by these rules or these tests.
Access grants and synthetic test acceptance must be reviewed against current
Members Only identity/roster workflows, actual account roles, and the existing
member portal. Database reads performed for rule checks may count toward
Firestore quotas; include them in the dry-run budget.
