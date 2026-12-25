# OneRoad — initial Firestore design (review only)

Status: proposed, no live rules or database changes authorized by this file. The existing Firebase Members Portal project is a candidate because it already serves Members Only authentication; retain existing accounts, UIDs and role boundaries. Proposed regional location: us-east4 (Northern Virginia), if the project's available default resource location permits it. Database location is immutable; confirm before provisioning. Use Firestore Standard and keep Spark. Keep the existing training project and all current Sheets, Workspace and portal integrations intact until independently accepted.

## Security foundation

Start with the accompanying deny-all rules. Do not use test mode. Only a restricted, explicitly authorized server-side migration process may work with a staged dataset; Firebase Admin/Google IAM permissions bypass Firestore client rules, so restrict those separately. Do not put credentials or real records in the public repository or browser. Client-side sidebar visibility is not data authorization. No new authentication providers, public rules, broad cloud roles, service keys or billing changes during setup.

Later rules and service authorization require positive tests for the exact currently approved roles: active member vs member applicant or expired/revoked member, account-scoped private profile, club-visible voluntarily uploaded motorcycle, owner-only motorcycle edits, approved administrator workflows, and limited shared-operations access. Administrative finance and audit access must remain separate from ordinary Members Only sign-in. Verify identity/roster linkage using stable official IDs, not unverified email/name matches. Define claims or a server-controlled grant model only after a role matrix review; never allow clients to change their privileges.

## Candidate collections (not yet a final schema)

| Domain | Candidate structured collections | Constraints / canonical mapping gate |
|---|---|---|
| Membership | members, memberAccounts, membershipYears, duesPayments | Stable member identifiers and verified account UID linkage; separate private contact fields from explicitly authorized directory projection; preserve historical statuses and dues exemptions/renewals. |
| Attendance & training | attendanceEvents, attendanceRecords, trainingEnrollments, trainingProgress, trainingCompletions | Preserve eligibility, dates, unrecorded vs absent, completion evidence, source history. Keep official training source while verifying. |
| Profile & garage | profileChangeRequests, vehicles, vehicleMediaRefs | Keep approval and audit trail; never let a member mutate someone else's vehicle. Uploaded bikes are club-visible within authorized access. Workspace/file permissions stay intact. |
| Finance & BFT | financeTransactions, financeAllocations, bankFeedEntries, eventBudgets, donationRecords, ticketRecords | Verify ledger authority; imported finance views are derived, not duplicate records. Store currency and amount as integer cents; preserve reconciliation, voids, original processor/transaction identity and audit lineage. Do not treat pending entries as posted. |
| Commerce | commerceOrders, orderItems, paymentRecords, checkoutReservations, fulfillmentRecords, merchandiseCatalog | Preserve checkout reservations, provider transaction IDs, idempotency, receipts, cancel/refund and inventory accuracy; no payment flow changes during copy. |
| Events & volunteer | events, volunteerAssignments, eventTasks, bikeNightAttendance | Preserve event IDs, attendance, capacity, assignments, repeat schedule and time zones. |
| Club operations | clubRecordRefs, decisions, actionItems, inventoryItems, sponsorships, tasks, auditEvents | Retain original Workspace files and existing access controls; store verified document IDs/references, not binary media or public links to protected files. Audit events append-only under approved service and retention requirements. |
| Public website | allowlistedPublicProjections | Separate, deliberately published aggregates/public content; never expose private canonical collection or infer permissions merely from the public site. |

Actual field maps require authoritative headers, stable keys, formula and duplicate classification, source writer verification, and review. No collection is live. Do not import all tabs one-for-one: reports/calculations should become validated derived queries or materialized projections, not duplicated ledgers. Keep source snapshots/private backups with appropriate access and counts/hashes. No sensitive content belongs in sample fixtures.

## Migration mechanics

1. Read-only export manifest: source workbook/tab and stable source row key; canonical vs report/archive classification; record count, validation errors and deterministic target keys in private workspace. Keep originals and a verified rollback point. Missing identifiers or ambiguous duplicates halt that batch.
2. Write dry-run manifest with proposed collection/document mapping, expected reads/writes/deletes/storage/egress and safety margin. Count document writes per created/updated record plus all derived writes, reads for reconciliation and potential repeated/query/index operations. Avoid unbounded scans and listeners on every member session.
3. Quota gate before every batch: fresh, independently verified current usage, valid projection, planned retry allowance, and no projected metric at or above 80% of free limits. Unknown/stale/expired values block. The manual UI only estimates; actual authorized runner must enforce this gate and handle provider errors. Use conservative bounded batches, checkpoint/resume, stable document keys and idempotent upserts. No automatic execution from the UI.
4. Verify source/target counts, stable-key uniqueness, required fields, totals and representative data; maintain one authoritative writer and verify deltas before switching. Preserve rollback and avoid duplicate notifications/payments. Reset daily checks in Pacific time and distinguish monthly network allowance and persistent storage.
5. Test one synthetic record before any real record batch. Do not enable public queries or ordinary-member reads until tested server-enforced rules and access review pass. Use sandbox payment tests and no production writes from test fixtures.
6. Verify Firebase Hosting preview, exact domain, sign-in, callbacks, roles, device layouts and legacy integrations before any production cutover or old-site retirement.

References: https://firebase.google.com/docs/firestore/locations ; https://firebase.google.com/docs/firestore/quotas ; https://docs.cloud.google.com/firestore/native/docs/monitor-usage
