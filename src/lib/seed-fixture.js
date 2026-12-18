// ============================================================
// SAMPLE FIXTURE: fictional brokerage deals used ONLY to populate an empty Jira
// project (the "Load sample deals" button and tools/seed-jira.mjs).
// Nothing here is read at runtime by the dashboard, the panel or Rovo:
// they read Jira. Every name, place and number below is made up.
//
// Each item has a stable `id`. It is stored on the created Jira issue as the
// label `dhs-<id>`, which is how re-running the seed finds what already exists
// (idempotency) without any custom field.
//
// `status` is the wanted Jira status CATEGORY: 'todo', 'progress' or 'done'.
// `assignee` is 'me' (the person who clicked the button) or null (unassigned):
// the app only has the Jira scopes it already uses, which cannot list other users.
// `dueInDays` is the closing date relative to the day of seeding (negative = overdue).
// ============================================================

// Label on every sample issue, so they are easy to find (and to clean up) in Jira.
export const SAMPLE_LABEL_TAG = 'dealhandoff-sample';
export const SAMPLE_DESCRIPTION = 'This is a fictional sample deal created by DealHandoff Radar. It is not real data.';

// Blocker issues that some deals are "blocked by".
export const SAMPLE_BLOCKERS = [
  { id: 'b1', summary: 'KYC documents pending from buyer' },
  { id: 'b2', summary: 'Sale agreement draft pending legal review' },
  { id: 'b3', summary: 'Stamp duty calculation pending' }
];

export const SAMPLE_DEALS = [
  {
    id: 'd1',
    summary: 'Plot 42, Whitefield - Residential Sale',
    status: 'progress',
    assignee: 'me',
    dueInDays: -3,
    blockedBy: ['b1'],
    handoffs: [{ id: 'h1', summary: 'Handoff to Legal Verification - Plot 42', status: 'todo', assignee: 'me' }]
  },
  {
    id: 'd2',
    summary: 'Flat 304, Koramangala - Resale',
    status: 'progress',
    assignee: 'me',
    dueInDays: 5,
    blockedBy: ['b2'],
    handoffs: [{ id: 'h2', summary: 'Handoff to Documentation - Flat 304', status: 'todo', assignee: null }]
  },
  {
    id: 'd3',
    summary: 'Villa 7, Sarjapur Road - New Project',
    status: 'progress',
    assignee: 'me',
    dueInDays: 21,
    blockedBy: [],
    handoffs: [{ id: 'h3', summary: 'Handoff to Site Visit team - Villa 7', status: 'progress', assignee: 'me' }]
  },
  {
    id: 'd4',
    summary: 'Shop 12, MG Road - Commercial Lease',
    status: 'progress',
    assignee: 'me',
    dueInDays: -6,
    blockedBy: ['b3'],
    handoffs: [] // deliberately missing: shows up as NO_HANDOFF
  },
  {
    id: 'd5',
    summary: 'Plot 18, Electronic City - Investment',
    status: 'todo',
    assignee: null,
    dueInDays: 14,
    blockedBy: [],
    handoffs: []
  },
  {
    id: 'd6',
    summary: 'Penthouse 21, Indiranagar - Resale',
    status: 'todo',
    assignee: 'me',
    dueInDays: 30,
    blockedBy: [],
    handoffs: [
      { id: 'h4', summary: 'Handoff to Listing team - Penthouse 21', status: 'todo', assignee: null },
      { id: 'h5', summary: 'Handoff to Photography - Penthouse 21', status: 'progress', assignee: 'me' }
    ]
  },
  {
    id: 'd7',
    summary: 'Bungalow 3, Jayanagar - Sale',
    status: 'progress',
    assignee: null,
    dueInDays: -1,
    blockedBy: [],
    handoffs: [{ id: 'h6', summary: 'Handoff to Closing team - Bungalow 3', status: 'todo', assignee: null }]
  },
  {
    id: 'd8',
    summary: 'Studio 9, HSR Layout - Rental',
    status: 'done',
    assignee: 'me',
    dueInDays: -10,
    blockedBy: [],
    handoffs: [{ id: 'h7', summary: 'Handoff to Move-in team - Studio 9', status: 'done', assignee: 'me' }]
  }
];

// Total number of Jira issues one full seed creates (deals + handoffs + blockers).
export const SAMPLE_ISSUE_COUNT =
  SAMPLE_DEALS.length + SAMPLE_DEALS.reduce((n, d) => n + d.handoffs.length, 0) + SAMPLE_BLOCKERS.length;
