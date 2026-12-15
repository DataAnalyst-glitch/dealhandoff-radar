// ============================================================
// Deterministic, read-only analysis. No network calls, no randomness:
// the same inputs always give the same answer, and every reason is listed.
// ============================================================

// Deal risk scoring. Each rule adds points and records a human-readable reason.
// Thresholds: score >= 6 HIGH, >= 3 MEDIUM, otherwise LOW.
export function scoreDealRisk(deal, linkedWork) {
  let score = 0;
  const reasons = [];

  if (deal.daysStalled >= 7) {
    score += 3;
    reasons.push(`Stalled for ${deal.daysStalled} days (7+ days).`);
  } else if (deal.daysStalled >= 4) {
    score += 2;
    reasons.push(`No progress for ${deal.daysStalled} days (4-6 days).`);
  }

  if (deal.blockers.length > 0) {
    score += Math.min(deal.blockers.length, 3);
    reasons.push(`${deal.blockers.length} pending blocker(s): ${deal.blockers.join('; ')}.`);
  }

  if (deal.handoffStatus === 'NOT_READY') {
    score += 2;
    reasons.push('Handoff is NOT_READY.');
  } else if (deal.handoffStatus === 'AWAITING_ACCEPTANCE') {
    score += 2;
    reasons.push('Handoff was sent and is still awaiting acceptance.');
  } else if (deal.handoffStatus === 'SENT') {
    score += 1;
    reasons.push('Handoff was sent but not yet accepted.');
  }

  if (!deal.owner) {
    score += 2;
    reasons.push('Deal has no owner.');
  }

  // Live graph input is optional: only count it when the graph answered.
  if (linkedWork && linkedWork.status === 'OK') {
    const open = linkedWork.items.filter((i) => !/^(done|closed|resolved)$/i.test(i.status));
    if (open.length > 0) {
      score += Math.min(open.length, 2);
      reasons.push(`${open.length} linked/blocking Jira work item(s) not done (Teamwork Graph (live)).`);
    }
  }

  const level = score >= 6 ? 'HIGH' : score >= 3 ? 'MEDIUM' : 'LOW';
  if (reasons.length === 0) reasons.push('No risk signals found in the available data.');
  return { level, score, reasons };
}

// Counts stalled (>= 7 days) and pending-handoff deals per key (team or stage).
export function countHolds(deals, keyOf) {
  const rows = {};
  for (const d of deals) {
    const key = keyOf(d) || 'Unassigned';
    if (!rows[key]) rows[key] = { name: key, stalled: 0, pendingHandoff: 0, total: 0, deals: [] };
    const stalled = d.status === 'STALLED';
    const pending = d.handoffStatus === 'SENT' || d.handoffStatus === 'AWAITING_ACCEPTANCE';
    if (stalled) rows[key].stalled++;
    if (pending) rows[key].pendingHandoff++;
    if (stalled || pending) {
      rows[key].total++;
      rows[key].deals.push(d.id);
    }
  }
  // Highest total first; name breaks ties so the order is stable.
  return Object.values(rows)
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

// Groups live Teamwork Graph work items by their Jira status name.
export function groupByStatus(items) {
  const counts = {};
  for (const i of items) counts[i.status] = (counts[i.status] || 0) + 1;
  return Object.entries(counts)
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
}
