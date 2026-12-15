import React, { useEffect, useState } from 'react';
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
    NOT_READY: '#6B778C',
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
// `twgLabel` is the label sent by the backend: 'Teamwork Graph (live)' only
// when the calls succeeded, otherwise 'Teamwork Graph (error)'.
function SourceTag({ twgLabel }) {
  const isError = twgLabel && twgLabel.includes('error');
  const bg = !twgLabel ? '#6B778C' : isError ? '#BF2600' : '#00875A';
  return (
    <span style={{
      background: bg, color: 'white',
      padding: '2px 8px', borderRadius: '10px', fontSize: '10px', fontWeight: 'bold'
    }}>
      {twgLabel || 'SAMPLE DATA'}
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

export default function App() {
  const [stalledDeals, setStalledDeals] = useState([]);
  const [pendingHandoffs, setPendingHandoffs] = useState([]);
  const [teamWorkload, setTeamWorkload] = useState([]);
  const [twg, setTwg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [activeTab, setActiveTab] = useState('stalled');

  useEffect(() => {
    Promise.all([
      invoke('get-stalled-deals', { days: '5' }),
      invoke('get-pending-handoffs', {}),
      invoke('get-team-workload', {}),
      invoke('get-twg-workload', {})
    ]).then(([stalled, handoffs, workload, twgResult]) => {
      setTwg(twgResult);
      setStalledDeals(stalled.deals || []);
      setPendingHandoffs(handoffs.handoffs || []);
      setTeamWorkload(workload.teams || []);
      setLoading(false);
    }).catch((e) => { setLoadError(String(e?.message || e)); setLoading(false); });
  }, []);

  if (loading) {
    return (
      <div style={{ padding: '24px', textAlign: 'center', color: '#6B778C' }}>
        Loading Brokerage Control Center...
      </div>
    );
  }

  const tabs = [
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
        <p style={{ color: '#BF2600', fontSize: '13px' }}>Could not load data: {loadError}</p>
      )}
      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
        {[
          { label: 'Stalled (sample)', value: stalledDeals.length, color: '#FF5630' },
          { label: 'Pending Handoffs (sample)', value: pendingHandoffs.length, color: '#FF8B00' },
          { label: 'Teams (sample)', value: teamWorkload.length, color: '#0052CC' },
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

      {activeTab !== 'workload' && <div style={{ marginBottom: '12px' }}><SourceTag /></div>}

      {activeTab === 'stalled' && (
        <div>
          {stalledDeals.length === 0 ? (
            <p style={{ color: '#6B778C' }}>No stalled deals. All deals are progressing.</p>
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
                👤 {deal.owner} · 🕒 {deal.daysStalled} days stalled
              </div>
              <div style={{ marginTop: '6px', fontSize: '13px', color: '#0052CC' }}>
                → {deal.nextAction}
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'handoffs' && (
        <div>
          {pendingHandoffs.length === 0 ? (
            <p style={{ color: '#6B778C' }}>No pending handoffs.</p>
          ) : pendingHandoffs.map(h => (
            <div key={h.dealRef} style={{
              background: '#FFFAE6', border: '1px solid #FFD700',
              borderRadius: '6px', padding: '16px', marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <strong>{h.dealRef}</strong>
                  <span style={{ color: '#6B778C', marginLeft: '8px', fontSize: '13px' }}>{h.title}</span>
                </div>
                <HandoffBadge status={h.handoffStatus} />
              </div>
              <div style={{ marginTop: '8px', fontSize: '13px', color: '#6B778C' }}>
                ▪ Stage: {h.stage} · Team: {h.team}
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
          <div style={{ marginBottom: '12px' }}><SourceTag /> <span style={{ fontSize: '12px', color: '#6B778C' }}>Sample deal workload by team</span></div>
          {teamWorkload.map(team => (
            <div key={team.team} style={{
              background: '#FAFBFC', border: '1px solid #DFE1E6',
              borderRadius: '6px', padding: '16px', marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <strong style={{ fontSize: '15px' }}>👥 {team.team}</strong>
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

      <p style={{ fontSize: '11px', color: '#97A0AF', marginTop: '24px', fontStyle: 'italic' }}>
        DealHandoff Radar — SAMPLE DATA: all deals, names and properties are fictional. The app is read-only; people decide and act in Jira.
      </p>
    </div>
  );
}
