// Offline preparation only. Inputs are trusted, complete administrative exports;
// never run on a browser, publish input, send invitations, or write account state.
// Password configuration is an admin assertion; do not export password hashes.
// emailVerified: null means the complete export did not expose verification evidence.
export function auditPortalRollout({rosterYear, roster, providerAccounts, providerExportComplete}) {
  if (!Number.isInteger(rosterYear) || rosterYear < 2000 || rosterYear > 2100 ||
      !Array.isArray(roster) || !Array.isArray(providerAccounts) ||
      providerExportComplete !== true) {
    throw new Error('A specified roster year and complete provider export are required.');
  }
  const norm = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const validUid = value => typeof value === 'string' && value.trim() === value && value.length > 0;
  const group = (items, key) => {
    const index = new Map();
    for (const item of items) {
      const k = key(item);
      index.set(k, [...(index.get(k) || []), item]);
    }
    return index;
  };
  if (roster.some(row => !row || typeof row.status !== 'string' || !row.status.trim()) ||
      providerAccounts.some(a => !a || !validUid(a.uid) || !validEmail(norm(a.email)) ||
        typeof a.passwordConfigured !== 'boolean' || (typeof a.emailVerified !== 'boolean' && a.emailVerified !== null) ||
        typeof a.disabled !== 'boolean')) {
    throw new Error('Incomplete or invalid account or roster export.');
  }
  const rosterByEmail = group(roster, r => norm(r.email));
  const providerByEmail = group(providerAccounts, a => norm(a.email));
  const providerByUid = group(providerAccounts, a => a.uid);
  const counts = {
    existingVerifiedPassword: 0, passwordSetupRequired: 0, newAccountRequired: 0,
    duplicateRosterEmail: 0, missingOrInvalidRosterEmail: 0,
    conflictingProviderIdentity: 0, disabledProviderAccount: 0, emailVerificationRequired: 0,
    emailVerificationUnknown: 0
  };
  let activeRecords = 0;
  for (const row of roster) {
    if (norm(row.status) !== 'active') continue;
    activeRecords++;
    const email = norm(row.email);
    if (!validEmail(email)) { counts.missingOrInvalidRosterEmail++; continue; }
    // Include inactive and archived records to avoid ambiguous ownership.
    if (rosterByEmail.get(email).length !== 1) { counts.duplicateRosterEmail++; continue; }
    const accounts = providerByEmail.get(email) || [];
    if (!accounts.length) { counts.newAccountRequired++; continue; }
    if (accounts.length !== 1 || providerByUid.get(accounts[0].uid).length !== 1) {
      counts.conflictingProviderIdentity++; continue;
    }
    const account = accounts[0];
    if (account.disabled) { counts.disabledProviderAccount++; continue; }
    if (!account.passwordConfigured) { counts.passwordSetupRequired++; continue; }
    if (account.emailVerified === null) { counts.emailVerificationUnknown++; continue; }
    if (account.emailVerified !== true) { counts.emailVerificationRequired++; continue; }
    counts.existingVerifiedPassword++;
  }
  // Aggregate output only. No UID/email and never an authorization decision.
  return {rosterYear, activeRecords, counts, mode: 'dry-run', grants: 0, invitations: 0};
}
