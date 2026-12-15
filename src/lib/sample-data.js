// ============================================================
// SAMPLE DATA — every deal, person, team and property below is
// fictional. It exists only so the app can be demonstrated on an
// empty Jira site. Nothing here is read from, or written to, Jira.
// ============================================================

// Label attached to every response that contains sample deals so the UI
// and the Rovo agent can always tell sample data apart from live data.
export const SAMPLE_LABEL = 'SAMPLE DATA';
export const SAMPLE_DISCLAIMER =
  'SAMPLE DATA: all deals, names, teams and properties are fictional.';

export const SAMPLE_DEALS = [
  {
    id: 'REOOPS-1',
    title: 'Plot 42, Whitefield — Residential Sale',
    stage: 'Legal Verification',
    owner: 'Priya Sharma',
    team: 'Legal Team',
    status: 'STALLED',
    lastActivity: '2026-12-08T10:00:00Z',
    daysStalled: 7,
    handoffStatus: 'AWAITING_ACCEPTANCE',
    blockers: ['KYC documents pending', 'Property encumbrance certificate missing'],
    nextAction: 'Follow up with buyer for KYC submission'
  },
  {
    id: 'REOOPS-2',
    title: 'Flat 304, Koramangala — Resale',
    stage: 'Documentation',
    owner: 'Rahul Verma',
    team: 'Documentation Team',
    status: 'AT_RISK',
    lastActivity: '2026-12-10T14:00:00Z',
    daysStalled: 5,
    handoffStatus: 'SENT',
    blockers: ['Sale agreement draft pending review'],
    nextAction: 'Send agreement draft to legal for review'
  },
  {
    id: 'REOOPS-3',
    title: 'Villa 7, Sarjapur Road — New Project',
    stage: 'Site Visit',
    owner: 'Anita Nair',
    team: 'Sales Team',
    status: 'ON_TRACK',
    lastActivity: '2026-12-14T09:00:00Z',
    daysStalled: 1,
    handoffStatus: 'ACCEPTED',
    blockers: [],
    nextAction: 'Site visit scheduled for Dec 16'
  },
  {
    id: 'REOOPS-4',
    title: 'Shop 12, MG Road — Commercial Lease',
    stage: 'Closing',
    owner: 'Vikram Patel',
    team: 'Closing Team',
    status: 'STALLED',
    lastActivity: '2026-12-06T11:00:00Z',
    daysStalled: 9,
    handoffStatus: 'NOT_READY',
    blockers: ['Stamp duty calculation pending', 'Registration appointment not booked'],
    nextAction: 'Book registration appointment at sub-registrar office'
  },
  {
    id: 'REOOPS-5',
    title: 'Plot 18, Electronic City — Investment',
    stage: 'Qualification',
    owner: null,
    team: null,
    status: 'AT_RISK',
    lastActivity: '2026-12-12T16:00:00Z',
    daysStalled: 3,
    handoffStatus: 'NOT_READY',
    blockers: ['No agent assigned'],
    nextAction: 'Assign qualified agent to this lead'
  }
];

// Wraps any payload with the sample-data labels.
function labelled(body) {
  return {
    ...body,
    dataLabel: SAMPLE_LABEL,
    disclaimer: SAMPLE_DISCLAIMER,
    timestamp: new Date().toISOString()
  };
}

// Deals stalled for at least `days` days (defaults to 7 when not a number).
export function getStalledDeals(days) {
  const threshold = parseInt(days, 10) || 7;
  const deals = SAMPLE_DEALS.filter((d) => d.daysStalled >= threshold).map((d) => ({
    dealRef: d.id,
    title: d.title,
    stage: d.stage,
    owner: d.owner || 'UNASSIGNED',
    daysStalled: d.daysStalled,
    handoffStatus: d.handoffStatus,
    nextAction: d.nextAction
  }));
  return labelled({ stalledCount: deals.length, threshold, deals });
}

// Handoffs that were sent but not yet accepted, optionally filtered by stage.
export function getPendingHandoffs(stage) {
  const filter = typeof stage === 'string' ? stage.toLowerCase() : '';
  let pending = SAMPLE_DEALS.filter(
    (d) => d.handoffStatus === 'SENT' || d.handoffStatus === 'AWAITING_ACCEPTANCE'
  );
  if (filter) pending = pending.filter((d) => d.stage.toLowerCase().includes(filter));
  return labelled({
    pendingCount: pending.length,
    handoffs: pending.map((d) => ({
      dealRef: d.id,
      title: d.title,
      stage: d.stage,
      team: d.team,
      handoffStatus: d.handoffStatus,
      blockers: d.blockers,
      nextAction: d.nextAction
    }))
  });
}

// Deal counts per sample team, optionally filtered by team name.
export function getSampleTeamWorkload(teamName) {
  const filter = typeof teamName === 'string' ? teamName.toLowerCase() : '';
  const byTeam = {};
  SAMPLE_DEALS.forEach((d) => {
    const team = d.team || 'Unassigned';
    if (!byTeam[team]) byTeam[team] = { active: 0, stalled: 0, atRisk: 0, deals: [] };
    if (d.status === 'STALLED') byTeam[team].stalled++;
    else if (d.status === 'AT_RISK') byTeam[team].atRisk++;
    else byTeam[team].active++;
    byTeam[team].deals.push(d.id);
  });
  let teams = Object.entries(byTeam).map(([team, data]) => ({ team, ...data }));
  if (filter) teams = teams.filter((t) => t.team.toLowerCase().includes(filter));
  return labelled({ teams });
}

// Finds one sample deal by key (case-insensitive). Returns null when unknown.
export function findDeal(dealRef) {
  if (typeof dealRef !== 'string') return null;
  return SAMPLE_DEALS.find((d) => d.id === dealRef.trim().toUpperCase()) || null;
}

// Full status of one sample deal.
export function getDealStatus(dealRef) {
  const deal = findDeal(dealRef);
  if (!deal) {
    return labelled({
      status: 'NOT_FOUND',
      message: `No sample deal matches "${dealRef}". Sample deals: ${SAMPLE_DEALS.map((d) => d.id).join(', ')}.`
    });
  }
  return labelled({
    dealRef: deal.id,
    title: deal.title,
    stage: deal.stage,
    status: deal.status,
    owner: deal.owner || 'UNASSIGNED',
    team: deal.team || 'UNASSIGNED',
    handoffStatus: deal.handoffStatus,
    daysStalled: deal.daysStalled,
    blockers: deal.blockers,
    nextAction: deal.nextAction,
    lastActivity: deal.lastActivity,
    humanReviewRequired: true
  });
}

// DRAFT ONLY. The app never creates Jira issues or edits deals: this returns
// text a human can copy into Jira themselves.
export function draftFollowupTask({ dealRef, taskSummary, assignee } = {}) {
  if (!dealRef || !taskSummary) {
    return { status: 'ERROR', message: 'dealRef and taskSummary are required.' };
  }
  const deal = findDeal(dealRef);
  if (!deal) {
    return labelled({ status: 'NOT_FOUND', message: `No sample deal matches "${dealRef}".` });
  }
  return labelled({
    status: 'DRAFT_ONLY',
    message:
      'Nothing was created in Jira. This is a draft for a human to review and create manually.',
    draft: {
      dealRef: deal.id,
      stage: deal.stage,
      summary: String(taskSummary),
      suggestedAssignee: assignee || 'Not specified'
    },
    humanAuthorizationRequired: true
  });
}
