import Resolver from '@forge/resolver';
import api, { route, storage } from '@forge/api';

const resolver = new Resolver();

// ============================================================
// DEMO DATA — Synthetic real estate brokerage scenario
// ============================================================
const DEMO_DEALS = [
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

// ============================================================
// ACTION: get-stalled-deals
// ============================================================
resolver.define('get-stalled-deals', async ({ payload }) => {
  const days = parseInt(payload.days) || 7;
  const stalled = DEMO_DEALS.filter(d => d.daysStalled >= days);
  return {
    stalledCount: stalled.length,
    deals: stalled.map(d => ({
      dealRef: d.id, title: d.title, stage: d.stage,
      owner: d.owner || 'UNASSIGNED', daysStalled: d.daysStalled,
      handoffStatus: d.handoffStatus, nextAction: d.nextAction
    })),
    threshold: days,
    timestamp: new Date().toISOString(),
    dataSource: 'DealHandoff demo data (synthetic brokerage scenario)',
    disclaimer: 'All names, properties and transactions are fictional.'
  };
});

// ============================================================
// ACTION: get-pending-handoffs
// ============================================================
resolver.define('get-pending-handoffs', async ({ payload }) => {
  const stageFilter = payload.stage?.toLowerCase();
  let pending = DEMO_DEALS.filter(d =>
    d.handoffStatus === 'SENT' || d.handoffStatus === 'AWAITING_ACCEPTANCE'
  );
  if (stageFilter) pending = pending.filter(d => d.stage.toLowerCase().includes(stageFilter));
  return {
    pendingCount: pending.length,
    handoffs: pending.map(d => ({
      dealRef: d.id, title: d.title, stage: d.stage,
      team: d.team, handoffStatus: d.handoffStatus,
      blockers: d.blockers, nextAction: d.nextAction
    })),
    timestamp: new Date().toISOString(),
    dataSource: 'DealHandoff demo data (synthetic brokerage scenario)'
  };
});

// ============================================================
// ACTION: get-team-workload
// ============================================================
resolver.define('get-team-workload', async ({ payload }) => {
  const teamFilter = payload.teamName?.toLowerCase();
  const teamMap = {};
  DEMO_DEALS.forEach(d => {
    const team = d.team || 'Unassigned';
    if (!teamMap[team]) teamMap[team] = { active: 0, stalled: 0, atRisk: 0, deals: [] };
    if (d.status === 'STALLED') teamMap[team].stalled++;
    else if (d.status === 'AT_RISK') teamMap[team].atRisk++;
    else teamMap[team].active++;
    teamMap[team].deals.push(d.id);
  });
  let workload = Object.entries(teamMap).map(([name, data]) => ({ team: name, ...data }));
  if (teamFilter) workload = workload.filter(t => t.team.toLowerCase().includes(teamFilter));
  return {
    teams: workload,
    timestamp: new Date().toISOString(),
    dataSource: 'DealHandoff demo data + illustrative Teamwork Graph relationships',
    disclaimer: 'Real Teamwork Graph API integration available via get-twg-relationships.'
  };
});

// ============================================================
// ACTION: get-deal-status
// ============================================================
resolver.define('get-deal-status', async ({ payload }) => {
  const dealRef = payload.dealRef || 'REOOPS-1';
  const deal = DEMO_DEALS.find(d => d.id === dealRef.toUpperCase());
  if (!deal) {
    return {
      status: 'NOT_FOUND',
      message: `Deal ${dealRef} not found. Available: ${DEMO_DEALS.map(d => d.id).join(', ')}`
    };
  }
  return {
    dealRef: deal.id, title: deal.title, stage: deal.stage,
    status: deal.status, owner: deal.owner || 'UNASSIGNED',
    team: deal.team || 'UNASSIGNED', handoffStatus: deal.handoffStatus,
    daysStalled: deal.daysStalled, blockers: deal.blockers,
    nextAction: deal.nextAction, lastActivity: deal.lastActivity,
    timestamp: new Date().toISOString(),
    dataSource: 'DealHandoff demo data (synthetic brokerage scenario)',
    humanReviewRequired: true
  };
});

// ============================================================
// ACTION: create-followup-task
// ============================================================
resolver.define('create-followup-task', async ({ payload }) => {
  const { dealRef, taskSummary, assignee } = payload;
  if (!dealRef || !taskSummary) return { status: 'ERROR', message: 'dealRef and taskSummary are required.' };
  const deal = DEMO_DEALS.find(d => d.id === dealRef.toUpperCase());
  if (!deal) return { status: 'NOT_FOUND', message: `Deal ${dealRef} not found.` };
  return {
    status: 'DEMO_MODE',
    message: `Follow-up task would be created: "${taskSummary}" for deal ${dealRef}.`,
    dealRef, taskSummary, assignee: assignee || 'Not specified',
    stage: deal.stage, timestamp: new Date().toISOString(),
    note: 'Demo mode: Real Jira task creation requires write:jira-work scope and user authorization.',
    humanAuthorizationRequired: true
  };
});

// ============================================================
// TEAMWORK GRAPH — Real API integration
// ============================================================
resolver.define('get-twg-relationships', async ({ payload, context }) => {
  try {
    const response = await api.asUser().requestTeamworkGraph({
      query: `
        query GetTeamMembers {
          teamMembers(first: 10) {
            nodes {
              user { displayName accountId }
              team { displayName }
            }
          }
        }
      `
    });
    const data = await response.json();
    if (data.errors) {
      return {
        status: 'API_ERROR',
        message: 'Teamwork Graph returned errors.',
        errors: data.errors,
        dataSource: 'Atlassian Teamwork Graph API',
        disclaimer: 'Teamwork Graph requires organization-level permissions.'
      };
    }
    const members = data?.data?.teamMembers?.nodes || [];
    return {
      status: 'OK',
      teamCount: new Set(members.map(m => m.team?.displayName)).size,
      memberCount: members.length,
      relationships: members.map(m => ({
        user: m.user?.displayName || 'Unknown',
        team: m.team?.displayName || 'Unknown'
      })),
      timestamp: new Date().toISOString(),
      dataSource: 'Atlassian Teamwork Graph API (live)',
      disclaimer: 'Results filtered by current user permissions.'
    };
  } catch (error) {
    return {
      status: 'UNAVAILABLE',
      message: 'Teamwork Graph API unavailable in this environment.',
      error: error.message,
      fallback: 'Using illustrative team data from demo dataset.',
      dataSource: 'DealHandoff demo data',
      timestamp: new Date().toISOString()
    };
  }
});

// ============================================================
// DEFAULT HANDLER
// ============================================================
resolver.define('getText', ({ payload, context }) => {
  return 'DealHandoff Radar — Real Estate Operations Hub';
});

export const handler = resolver.getDefinitions();
