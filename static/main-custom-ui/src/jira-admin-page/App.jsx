import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';

function StatusBadge({ status }) {
  const colors = {
    STALLED: { bg: '#FF5630', text: 'white' },
    AT_RISK: { bg: '#FF8B00', text: 'white' },
    ON_TRACK: { bg: '#36B37E', text: 'white' },
  };
  const style = colors[status] || { bg: '#6B778C', text: 'white' };
  return (
    <span style={{
      background: style.bg, color: style.text,
      padding: '2px 8px', borderRadius: '4px',
      fontSize: '11px', fontWeight: 'bold'
    }}>
      {status}
    </span>
  );
}

function HandoffBadge({ status }) {
  const colors = {
    AWAITING_ACCEPTANCE: '#FF8B00',
    SENT: '#0052CC',
    ACCEPTED: '#36B37E',
    NO_HANDOFF: '#6B778C',
    COMPLETED: '#36B37E',
    BLOCKED: '#FF5630',
  };
  return (
    <span style={{
      background: colors[status] || '#6B778C', color: 'white',
      padding: '2px 6px', borderRadius: '3px',
      fontSize: '10px'
    }}>
      {status}
    </span>
  );
}

// Small pill that says where a block of data comes from.
// `label` is the label sent by the backend: 'Jira (live)' or 'Teamwork Graph (live)'
// only when the calls succeeded, otherwise '... (error)'.
function SourceTag({ twgLabel }) {
  const isError = !twgLabel || twgLabel.includes('error');
  const bg = isError ? '#BF2600' : '#00875A';
  return (
    <span style={{
      background: bg, color: 'white',
      padding: '2px 8px', borderRadius: '10px', fontSize: '10px', fontWeight: 'bold'
    }}>
      {twgLabel || 'Jira (error)'}
    </span>
  );
}

// Renders one live Teamwork Graph list, or its error. Errors are never hidden.
function TwgList({ title, part, render }) {
  if (!part) return null;
  return (
    <div style={{ marginBottom: '12px' }}>
      <strong style={{ fontSize: '13px' }}>{title}</strong>
      {part.status !== 'OK' ? (
        <div style={{ color: '#BF2600', fontSize: '12px', marginTop: '4px' }}>
          Teamwork Graph error: {part.error}
          {(part.errors || []).map((e, i) => <div key={i}>• {e.message}</div>)}
        </div>
      ) : part.items.length === 0 ? (
        <div style={{ color: '#6B778C', fontSize: '12px', marginTop: '4px' }}>None returned.</div>
      ) : (
        <ul style={{ margin: '4px 0 0 0', paddingLeft: '18px', fontSize: '13px' }}>
          {part.items.map((item) => <li key={item.id}>{render(item)}</li>)}
        </ul>
      )}
    </div>
  );
}


// ---- Teamwork Graph team insights (Team Bottleneck tab, stalled-deal chips) ----

// Small pill used for counts.
function Pill({ children, color = '#42526E', bg = '#EBECF0' }) {
  return (
    <span style={{ background: bg, color, padding: '2px 8px', borderRadius: '10px', fontSize: '11px', marginRight: '6px' }}>
      {children}
    </span>
  );
}

// One Teamwork Graph team: members with their open Jira work, plus the stalled /
// pending-handoff counts that decide the bottleneck. `team` comes from get-team-insights.
function TeamCard({ team }) {
  const hot = team.isBottleneck;
  return (
    <div style={{
      background: hot ? '#FFEBE6' : '#FAFBFC', border: `${hot ? 2 : 1}px solid ${hot ? '#BF2600' : '#DFE1E6'}`,
      borderRadius: '6px', padding: '16px', marginBottom: '12px'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <strong style={{ fontSize: '15px' }}>👥 {team.name}</strong>
        {hot && <span style={{ background: '#BF2600', color: 'white', padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold' }}>BOTTLENECK TEAM</span>}
      </div>
      <div style={{ marginTop: '8px' }}>
        <Pill>{team.openDeals} open deal{team.openDeals === 1 ? '' : 's'}</Pill>
        <Pill color="#BF2600" bg="#FFEBE6">{team.stalled} stalled</Pill>
        <Pill color="#974F0C" bg="#FFF0B3">{team.pendingHandoffs} pending handoff{team.pendingHandoffs === 1 ? '' : 's'}</Pill>
      </div>
      <div style={{ marginTop: '8px', fontSize: '13px', color: '#172B4D' }}>
        <strong>Members: </strong>
        {team.members.length === 0
          ? <span style={{ color: '#6B778C' }}>none returned by Teamwork Graph</span>
          : team.members.map((m) => `${m.name} (${m.openWork === null ? 'workload n/a' : `${m.openWork} open`})`).join(' · ')}
      </div>
      {(team.dealKeys.length > 0 || team.handoffKeys.length > 0) && (
        <div style={{ marginTop: '6px', fontSize: '12px', color: '#6B778C' }}>
          {team.dealKeys.length > 0 && <>Stalled deals: {team.dealKeys.join(', ')}. </>}
          {team.handoffKeys.length > 0 && <>Pending handoffs: {team.handoffKeys.join(', ')}.</>}
        </div>
      )}
    </div>
  );
}

// Headline tab: stalled deals and pending handoffs grouped by Teamwork Graph team.
function TeamBottleneckTab({ insights }) {
  if (!insights) {
    return <p style={{ color: '#6B778C' }}>Reading teams from Teamwork Graph...</p>;
  }
  const label = insights.dataLabel || 'Teamwork Graph (error)';
  if (!insights.teams) {
    return (
      <div>
        <div style={{ marginBottom: '12px' }}><SourceTag twgLabel={label} /></div>
        <p style={{ color: '#BF2600', fontSize: '13px' }}>Could not build the team view: {insights.error || 'unknown error'}</p>
      </div>
    );
  }
  const none = insights.noTeam;
  return (
    <div>
      <div style={{ marginBottom: '12px' }}>
        <SourceTag twgLabel={label} />{' '}
        <span style={{ fontSize: '12px', color: '#6B778C' }}>Teams and members: Teamwork Graph. Deals and handoffs: Jira (live).</span>
      </div>
      {(insights.errors || []).length > 0 && (
        <div style={{ color: '#BF2600', fontSize: '12px', marginBottom: '12px' }}>
          Some Teamwork Graph calls failed, so numbers may be incomplete:
          {insights.errors.map((e, i) => <div key={i}>• {e.what}: {e.error}</div>)}
        </div>
      )}
      {insights.capped && (
        <div style={{ color: '#974F0C', fontSize: '12px', marginBottom: '12px' }}>
          Safety cap reached (max {insights.caps.users} people, {insights.caps.teams} teams) and it left out teams or people holding stalled work: the view is partial.
        </div>
      )}
      {/* The banner text is built by the backend: a single team is named only when it strictly has the most. */}
      {insights.bottleneck.kind !== 'none' ? (
        <div style={{
          background: insights.bottleneck.kind === 'single' ? '#FFEBE6' : '#FFFAE6',
          border: `1px solid ${insights.bottleneck.kind === 'single' ? '#BF2600' : '#FF8B00'}`,
          borderRadius: '6px', padding: '12px 16px', marginBottom: '16px', fontSize: '14px', color: '#172B4D'
        }}>
          <strong>{insights.bottleneck.text}</strong>
          {insights.bottleneck.kind === 'tie' && (
            <div style={{ marginTop: '6px', fontSize: '13px' }}>
              Tied teams: {insights.bottleneck.teams.join(', ')}.
            </div>
          )}
          {(insights.bottleneck.dealKeys.length > 0 || insights.bottleneck.handoffKeys.length > 0) && (
            <div style={{ marginTop: '6px', fontSize: '13px' }}>
              {insights.bottleneck.kind === 'tie' ? 'Shared' : 'Its'} stalled deals: {insights.bottleneck.dealKeys.join(', ') || 'none'}.
              {' '}Pending handoffs: {insights.bottleneck.handoffKeys.join(', ') || 'none'}.
            </div>
          )}
          {insights.bottleneckBlockers.length > 0 && (
            <div style={{ marginTop: '6px', fontSize: '13px' }}>
              Open linked work behind {insights.bottleneck.kind === 'tie' ? 'them' : 'its stalled deals'} (Teamwork Graph):{' '}
              {insights.bottleneckBlockers.map((b) => `${b.key} ${b.title} [${b.stage}] on ${b.dealRef}`).join(' · ')}
            </div>
          )}
        </div>
      ) : (
        <p style={{ color: '#6B778C', fontSize: '13px' }}>{insights.bottleneck.text}</p>
      )}
      {insights.teams.length === 0 && (
        <p style={{ color: '#6B778C', fontSize: '13px' }}>
          Teamwork Graph returned no team for any deal owner, so nothing can be grouped by team. Create teams in Atlassian Administration and add the deal owners to them.
        </p>
      )}
      {insights.teams.map((t) => <TeamCard key={t.teamId} team={t} />)}
      {insights.hiddenTeams > 0 && (
        <p style={{ fontSize: '12px', color: '#6B778C' }}>{insights.hiddenTeams} other team{insights.hiddenTeams === 1 ? ' has' : 's have'} no deals or handoffs.</p>
      )}
      {(none.openDeals > 0 || none.stalled + none.pendingHandoffs > 0) && (
        <div style={{ background: '#F4F5F7', border: '1px dashed #97A0AF', borderRadius: '6px', padding: '16px', marginBottom: '12px' }}>
          <strong>No Teamwork Graph team</strong>
          <div style={{ marginTop: '6px', fontSize: '13px', color: '#42526E' }}>
            {none.owners.join(', ') || 'none'} · {none.openDeals} open deal{none.openDeals === 1 ? '' : 's'} · {none.stalled} stalled · {none.pendingHandoffs} pending handoff{none.pendingHandoffs === 1 ? '' : 's'}
          </div>
        </div>
      )}
      <p style={{ fontSize: '11px', color: '#6B778C' }}>{insights.note}</p>
    </div>
  );
}

// Inline under a stalled deal: why it is stalled (linked work from Teamwork Graph)
// and who in the owner's team has capacity (read-only suggestion).
function StalledInsight({ insight, loading }) {
  if (loading) return <div style={{ marginTop: '8px', fontSize: '12px', color: '#6B778C' }}>Reading linked work and team from Teamwork Graph...</div>;
  if (!insight) return null;
  const lw = insight.linkedWork;
  const cap = insight.capacity;
  return (
    <div style={{ marginTop: '10px', borderTop: '1px dashed #DFE1E6', paddingTop: '8px', fontSize: '12px' }}>
      <div>
        <strong style={{ color: '#172B4D' }}>Why stalled: </strong>
        {lw.status !== 'OK' ? (
          <span style={{ color: '#BF2600' }}>Teamwork Graph (error): {lw.error}</span>
        ) : lw.items.length === 0 ? (
          <span style={{ color: '#6B778C' }}>Teamwork Graph (live): no linked work found, so nothing there explains the stall.</span>
        ) : lw.items.map((i) => (
          <span key={i.key} style={{
            display: 'inline-block', margin: '0 6px 4px 0', padding: '2px 8px', borderRadius: '10px',
            background: i.done ? '#EBECF0' : i.blocker ? '#FFEBE6' : '#DEEBFF',
            color: i.done ? '#6B778C' : i.blocker ? '#BF2600' : '#0747A6',
            textDecoration: i.done ? 'line-through' : 'none'
          }}>
            {i.blocker ? '⛔ blocker ' : '🔗 linked '}{i.key} {i.title} [{i.stage}]
          </span>
        ))}
      </div>
      <div style={{ marginTop: '4px' }}>
        <strong style={{ color: '#172B4D' }}>Who has capacity: </strong>
        {cap.status === 'OK' ? (
          <span style={{ color: '#006644' }}>
            {cap.suggestion.name} ({cap.suggestion.team}) has the fewest open items: {cap.suggestion.openWork}
            {typeof cap.ownerOpenWork === 'number' ? ` vs ${cap.ownerOpenWork} for the owner` : ''}.
            {' '}Suggestion only; nothing is reassigned.
          </span>
        ) : (
          <span style={{ color: '#6B778C' }}>{cap.reason}</span>
        )}
      </div>
    </div>
  );
}

// Shown only when the Jira site has no issue labelled "deal". Offers to create fictional
// sample deals in a project the user picks, after an explicit confirmation.
function EmptyState({ onLoaded }) {
  const [projects, setProjects] = useState(null); // null = not asked yet
  const [projectKey, setProjectKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  // A ref changes immediately, unlike state, so a fast double-click cannot start two seeds.
  const running = useRef(false);

  // Step 1: the user presses "Load sample deals" -> list the projects they can create issues in.
  const start = async () => {
    setBusy(true); setError(null);
    try {
      const r = await invoke('list-sample-projects', {});
      if (r.status !== 'OK') throw new Error(r.error || 'Could not list projects.');
      setProjects(r.projects);
      if (r.projects.length > 0) setProjectKey(r.projects[0].key);
    } catch (e) { setError(String(e?.message || e)); }
    setBusy(false);
  };

  // Step 2: the user confirms -> create the sample issues in the chosen project.
  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(null);
    try {
      const r = await invoke('seed-sample-deals', { projectKey });
      setResult(r);
      if (r.status !== 'OK') setError((r.errors || []).join(' | ') || 'Some issues could not be created.');
    } catch (e) { setError(String(e?.message || e)); }
    running.current = false;
    setBusy(false);
  };

  const created = result?.created?.length || 0;
  return (
    <div style={{ background: '#F4F5F7', border: '1px dashed #97A0AF', borderRadius: '8px', padding: '24px' }}>
      <strong style={{ fontSize: '16px', color: '#172B4D' }}>No deals found in Jira yet</strong>
      <p style={{ fontSize: '13px', color: '#6B778C', margin: '8px 0 16px 0' }}>
        DealHandoff Radar reads Jira: a deal is an issue labelled <code>deal</code>, a handoff is an issue
        labelled <code>handoff</code> linked to its deal. You can label your own issues, or load fictional
        sample deals to see the dashboard working.
      </p>

      {!projects && !result && (
        <button disabled={busy} onClick={start} style={{
          padding: '8px 16px', border: 'none', borderRadius: '4px', background: '#0052CC',
          color: 'white', fontSize: '14px', cursor: busy ? 'default' : 'pointer'
        }}>
          {busy ? 'Loading...' : 'Load sample deals'}
        </button>
      )}

      {projects && !result && (projects.length === 0 ? (
        <p style={{ color: '#BF2600', fontSize: '13px' }}>You cannot create issues in any Jira project.</p>
      ) : (
        <div>
          <label style={{ fontSize: '13px', color: '#172B4D' }}>
            Create the sample issues in project:{' '}
            <select value={projectKey} onChange={(e) => setProjectKey(e.target.value)} style={{ fontSize: '13px', padding: '4px' }}>
              {projects.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.key})</option>)}
            </select>
          </label>
          <p style={{ fontSize: '12px', color: '#6B778C', margin: '8px 0' }}>
            This will create about 18 fictional issues in {projectKey} (8 deals, 7 handoffs, 3 blockers), link them,
            and move some of them to In Progress / Done. Nothing that already exists is changed. Running it again
            creates nothing new.
          </p>
          <button disabled={busy} onClick={confirm} style={{
            padding: '8px 16px', border: 'none', borderRadius: '4px', background: '#0052CC',
            color: 'white', fontSize: '14px', cursor: busy ? 'default' : 'pointer'
          }}>
            {busy ? 'Creating issues...' : `Confirm: create sample deals in ${projectKey}`}
          </button>
        </div>
      ))}

      {error && <p style={{ color: '#BF2600', fontSize: '13px', marginTop: '12px' }}>{error}</p>}

      {result && (
        <div style={{ marginTop: '12px', fontSize: '13px', color: '#172B4D' }}>
          {created > 0
            ? <>Created {created} issues in {result.projectKey}: {result.created.map((c) => c.key).join(', ')}.</>
            : <>Nothing new was created. {(result.notes || [])[0]}</>}
          {(result.notes || []).slice(created > 0 ? 0 : 1).map((n, i) => (
            <div key={i} style={{ color: '#6B778C', fontSize: '12px' }}>{n}</div>
          ))}
          <div style={{ marginTop: '12px' }}>
            <div style={{ color: '#6B778C', fontSize: '12px', marginBottom: '6px' }}>
              Jira search can take a few seconds to index new issues. If the dashboard looks incomplete, reload it again.
            </div>
            <button onClick={onLoaded} style={{
              padding: '6px 14px', border: '1px solid #0052CC', borderRadius: '4px',
              background: 'white', color: '#0052CC', fontSize: '13px', cursor: 'pointer'
            }}>
              Reload dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [stalledDeals, setStalledDeals] = useState([]);
  const [pendingHandoffs, setPendingHandoffs] = useState([]);
  const [teamWorkload, setTeamWorkload] = useState([]);
  const [twg, setTwg] = useState(null);
  const [jiraLabel, setJiraLabel] = useState(null);
  const [isEmpty, setIsEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [teamInsights, setTeamInsights] = useState(null);
  const [activeTab, setActiveTab] = useState('teams');

  // Reads deals and handoffs from Jira (one call) and workload from Teamwork Graph.
  const load = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      invoke('get-dashboard', {}),
      invoke('get-twg-workload', {})
    ]).then(([dashboard, twgResult]) => {
      setTwg(twgResult);
      setJiraLabel(dashboard.dataLabel);
      if (dashboard.status !== 'OK') {
        setLoadError(dashboard.error || 'Jira returned an error.');
      } else {
        setIsEmpty(dashboard.empty);
        setStalledDeals(dashboard.stalled.deals || []);
        setPendingHandoffs(dashboard.handoffs.handoffs || []);
        setTeamWorkload(dashboard.workload.owners || []);
      }
      setLoading(false);
    }).catch((e) => { setLoadError(String(e?.message || e)); setLoading(false); });
  };

  // Teamwork Graph team view. Loaded separately so the Jira tabs show first.
  const loadTeams = () => {
    setTeamInsights(null);
    invoke('get-team-insights', {})
      .then(setTeamInsights)
      .catch((e) => setTeamInsights({ dataLabel: 'Teamwork Graph (error)', status: 'ERROR', error: String(e?.message || e) }));
  };

  useEffect(() => { load(); loadTeams(); }, []);

  if (loading) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: '#6B778C' }}>
        Loading Brokerage Control Center...
      </div>
    );
  }

  const tabs = [
    { id: 'teams', label: 'Team Bottleneck' },
    { id: 'stalled', label: `Stalled Deals (${stalledDeals.length})` },
    { id: 'handoffs', label: `Pending Handoffs (${pendingHandoffs.length})` },
    { id: 'workload', label: `Team Workload (${teamWorkload.length})` },
  ];

  return (
    <div style={{ fontFamily: 'sans-serif', padding: '24px', maxWidth: '960px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 'bold', color: '#0052CC', margin: 0 }}>
          DealHandoff Radar
        </h1>
        <p style={{ color: '#6B778C', margin: '4px 0 0 0', fontSize: '14px' }}>
          Brokerage Control Center — Track deals, detect handoff gaps, move stalled work forward
        </p>
      </div>

      {loadError && (
        <p style={{ color: '#BF2600', fontSize: '13px' }}>Could not load data from Jira: {loadError}</p>
      )}
      {isEmpty && !loadError && <EmptyState onLoaded={load} />}
      {!isEmpty && <>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
        {[
          { label: 'Stalled (Jira)', value: stalledDeals.length, color: '#FF5630' },
          { label: 'Pending Handoffs (Jira)', value: pendingHandoffs.length, color: '#FF8B00' },
          { label: 'Owners (Jira)', value: teamWorkload.length, color: '#0052CC' },
        ].map(card => (
          <div key={card.label} style={{
            flex: '1 1 140px', background: '#F4F5F7',
            border: `2px solid ${card.color}`, borderRadius: '8px',
            padding: '12px 16px', textAlign: 'center'
          }}>
            <div style={{ fontSize: '28px', fontWeight: 'bold', color: card.color }}>
              {card.value}
            </div>
            <div style={{ fontSize: '12px', color: '#6B778C' }}>{card.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '0', borderBottom: '2px solid #DFE1E6', marginBottom: '20px' }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
            padding: '8px 16px', border: 'none', background: 'none',
            cursor: 'pointer', fontSize: '14px', fontWeight: activeTab === tab.id ? 'bold' : 'normal',
            color: activeTab === tab.id ? '#0052CC' : '#6B778C',
            borderBottom: activeTab === tab.id ? '2px solid #0052CC' : 'none',
            marginBottom: '-2px'
          }}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab !== 'workload' && activeTab !== 'teams' && <div style={{ marginBottom: '12px' }}><SourceTag twgLabel={jiraLabel} /></div>}

      {activeTab === 'teams' && <TeamBottleneckTab insights={teamInsights} />}

      {activeTab === 'stalled' && (
        <div>
          {stalledDeals.length === 0 ? (
            <p style={{ color: '#6B778C' }}>No stalled deals. Every open deal has recent Jira activity and a closing date in the future.</p>
          ) : stalledDeals.map(deal => (
            <div key={deal.dealRef} style={{
              background: '#FAFBFC', border: '1px solid #DFE1E6',
              borderRadius: '6px', padding: '16px', marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <strong style={{ color: '#172B4D' }}>{deal.dealRef}</strong>
                  <span style={{ color: '#6B778C', marginLeft: '8px', fontSize: '13px' }}>{deal.title}</span>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', color: '#6B778C' }}>{deal.stage}</span>
                  <HandoffBadge status={deal.handoffStatus} />
                </div>
              </div>
              <div style={{ marginTop: '8px', fontSize: '13px', color: '#6B778C' }}>
                👤 {deal.owner} · 🕒 {(deal.stalledReasons || []).join(' · ')}
              </div>
              <div style={{ marginTop: '6px', fontSize: '13px', color: '#0052CC' }}>
                → {deal.nextAction}
              </div>
              <StalledInsight
                loading={!teamInsights}
                insight={teamInsights?.stalledDeals?.find((x) => x.dealRef === deal.dealRef)}
              />
            </div>
          ))}
        </div>
      )}

      {activeTab === 'handoffs' && (
        <div>
          {pendingHandoffs.length === 0 ? (
            <p style={{ color: '#6B778C' }}>No pending handoffs.</p>
          ) : pendingHandoffs.map(h => (
            <div key={h.handoffKey} style={{
              background: '#FFFAE6', border: '1px solid #FFD700',
              borderRadius: '6px', padding: '16px', marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <strong>{h.dealRef || h.handoffKey}</strong>
                  <span style={{ color: '#6B778C', marginLeft: '8px', fontSize: '13px' }}>{h.title}</span>
                </div>
                <HandoffBadge status={h.handoffStatus} />
              </div>
              <div style={{ marginTop: '8px', fontSize: '13px', color: '#6B778C' }}>
                ▪ Stage: {h.stage} · Handoff {h.handoffKey}: {h.assignee}
              </div>
              {h.blockers?.length > 0 && (
                <div style={{ marginTop: '6px', fontSize: '12px', color: '#FF5630' }}>
                  ⛔ {h.blockers.join(' · ')}
                </div>
              )}
              <div style={{ marginTop: '6px', fontSize: '13px', color: '#0052CC' }}>
                → {h.nextAction}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'workload' && (
        <div>
          <div style={{
            background: twg && twg.status === 'OK' ? '#E3FCEF' : '#FFEBE6',
            border: `1px solid ${twg && twg.status === 'OK' ? '#00875A' : '#BF2600'}`,
            borderRadius: '6px', padding: '16px', marginBottom: '20px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <strong>Your teams and assigned work</strong>
              <SourceTag twgLabel={twg ? twg.dataLabel : 'Teamwork Graph (error)'} />
            </div>
            {!twg ? (
              <p style={{ fontSize: '12px' }}>No Teamwork Graph response.</p>
            ) : twg.status === 'ERROR' && twg.error ? (
              <p style={{ color: '#BF2600', fontSize: '12px' }}>Teamwork Graph error: {twg.error}</p>
            ) : (
              <>
                <TwgList title="Teams you belong to" part={twg.teams} render={(t) => t.name} />
                <TwgList title="Jira work assigned to you" part={twg.assignedWork}
                  render={(w) => `${w.key ? w.key + ': ' : ''}${w.title} [${w.status}]`} />
                <p style={{ fontSize: '11px', color: '#6B778C', margin: 0 }}>{twg.note}</p>
              </>
            )}
          </div>
          <div style={{ marginBottom: '12px' }}><SourceTag twgLabel={jiraLabel} /> <span style={{ fontSize: '12px', color: '#6B778C' }}>Open deals by owner</span></div>
          {teamWorkload.map(team => (
            <div key={team.owner} style={{
              background: '#FAFBFC', border: '1px solid #DFE1E6',
              borderRadius: '6px', padding: '16px', marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <strong style={{ fontSize: '15px' }}>👥 {team.owner}</strong>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {team.stalled > 0 && <StatusBadge status="STALLED" />}
                  {team.atRisk > 0 && <StatusBadge status="AT_RISK" />}
                  {team.active > 0 && <StatusBadge status="ON_TRACK" />}
                </div>
              </div>
              <div style={{ marginTop: '8px', fontSize: '13px', color: '#6B778C' }}>
                {team.stalled} stalled · {team.atRisk} at risk · {team.active} on track
                · Deals: {team.deals?.join(', ')}
              </div>
            </div>
          ))}
        </div>
      )}

      </>}

      <p style={{ fontSize: '11px', color: '#97A0AF', marginTop: '24px', fontStyle: 'italic' }}>
        DealHandoff Radar — deals and handoffs are read live from Jira (issues labelled "deal" and "handoff"). The app never edits, moves or closes a deal by itself; people decide and act in Jira.
      </p>
    </div>
  );
}
