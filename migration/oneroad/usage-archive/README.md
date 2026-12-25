# OneRoad private usage archive — staged, not deployed

Cloud Monitoring's Firestore operation metrics have a limited retention window. The
OneRoad preview reads the previous 30 completed Pacific quota days on demand.
This standalone Apps Script design keeps a private long-term history even when
the portal is closed. It does **not** create Firestore documents or change billing.

Deployment gate (not yet authorized/tested):
1. Create a new, owner-only Google Apps Script project under the club Web
   Administrator account. Do not share it or deploy an anonymous web app.
2. Review manifest and consent to the four narrowly listed scopes. Set
   ONEROAD_OWNER_EMAIL in the project's script properties to the verified owner.
   Verify the script's associated project supports the Monitoring API and that
   the owner already has permission to read the target Firebase metrics.
   Do not create broad IAM roles, keys, change OAuth configuration or upgrade
   billing without separate review.
3. Run one manual archive capture and compare the three metrics and Pacific
   date with the Firebase console. Empty responses stay unknown. Validate
   existing day records before installing a time-driven trigger.
4. Install the daily trigger as that owner. The collector rechecks the prior
   three complete days at approximately 4 AM Pacific. Errors leave private
   records with explicit missing/retained states. Transport/authorization failures throw for the owner's
   trigger failure notification. No email recipient is configured by this code.
5. Before integrating archive history into the portal, design authenticated
   retrieval restricted to this owner (private storage, no public data endpoint).
   Until that is accepted, the live 30-day picker and this archive are separate.
6. Test script storage capacity and establish private export/extension before
   the conservative 400 KB stop; never automatically delete old days.

All stored values are aggregate operational estimates, not authoritative billing
totals. Quota calculations must still require independently verified inputs.
The owner's user properties hold at most one record per Pacific date.
No club member, transaction, roster, credential, or source data is stored.
