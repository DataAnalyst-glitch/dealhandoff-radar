import React, { useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';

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

export default function App() {
  const [deal, setDeal] = useState(null);
  const [linked, setLinked] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [issueKey, setIssueKey] = useState(null);

  useEffect(() => {
    view.getContext().then(ctx => {
      const key = ctx?.extension?.issue?.key || '';
      setIssueKey(key);
      // Deal details read from Jira (the issue, or the deal a handoff belongs to) and Teamwork Graph linked work.
      return Promise.all([
        invoke('get-deal-status', { dealRef: key }),
        invoke('get-twg-linked-work', {})
      ]);
    }).then(([result, linkedResult]) => {
      setDeal(result);
      setLinked(linkedResult);
      setLoading(false);
    }).catch((e) => { setLoadError(String(e?.message || e)); setLoading(false); });
  }, []);

  if (loading) {
    return <div style={{ padding: '16px', color: '#6B778C' }}>Loading deal intelligence...</div>;
  }

  const linkedBlock = (
    <div style={{ background: '#E3FCEF', border: '1px solid #00875A', borderRadius: '6px', padding: '10px', marginTop: '12px' }}>
      <strong style={{ fontSize: '13px' }}>Linked and blocking work </strong>
      <span style={{
        background: linked && linked.status === 'OK' ? '#00875A' : '#BF2600',
        color: 'white', padding: '1px 6px', borderRadius: '8px', fontSize: '10px'
      }}>
        {linked && linked.status === 'OK' ? 'Teamwork Graph (live)' : 'Teamwork Graph (error)'}
      </span>
      {!linked ? null : linked.status !== 'OK' ? (
        <div style={{ color: '#BF2600', fontSize: '12px', marginTop: '4px' }}>
          Teamwork Graph error: {linked.error}
          {(linked.errors || []).map((e, i) => <div key={i}>• {e.message}</div>)}
        </div>
      ) : linked.items.length === 0 ? (
        <div style={{ color: '#6B778C', fontSize: '12px', marginTop: '4px' }}>No linked work returned.</div>
      ) : (
        <ul style={{ margin: '4px 0 0 0', paddingLeft: '16px', fontSize: '13px' }}>
          {linked.items.map((w) => <li key={w.id}>{w.key ? w.key + ': ' : ''}{w.title} [{w.status}]</li>)}
        </ul>
      )}
    </div>
  );

  if (loadError) {
    return <div style={{ padding: '16px', color: '#BF2600', fontSize: '13px' }}>Could not load: {loadError}</div>;
  }

  if (!deal || deal.status === 'NOT_FOUND' || deal.status === 'ERROR') {
    return (
      <div style={{ padding: '16px' }}>
        <p style={{ color: deal && deal.status === 'ERROR' ? '#BF2600' : '#6B778C', fontSize: '13px' }}>
          {deal && deal.status === 'ERROR'
            ? `Jira error: ${deal.error}`
            : `${issueKey} is not a deal. Add the label "deal" to this issue to see deal intelligence here.`}
        </p>
        {linkedBlock}
      </div>
    );
  }

  return (
    <div style={{ fontFamily: 'sans-serif', padding: '16px' }}>
      <div style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <strong style={{ color: '#172B4D', fontSize: '15px' }}>Deal Intelligence</strong>
          <StatusBadge status={deal.status} />
        </div>
        <p style={{ color: '#6B778C', fontSize: '12px', margin: '4px 0 0 0' }}>
          {deal.title}{deal.viaHandoff ? ` (deal of handoff ${deal.viaHandoff})` : ''}
        </p>
      </div>

      <div style={{ background: '#F4F5F7', borderRadius: '6px', padding: '12px', marginBottom: '12px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px' }}>
          <div>
            <span style={{ color: '#6B778C' }}>Stage: </span>
            <strong>{deal.stage}</strong>
          </div>
          <div>
            <span style={{ color: '#6B778C' }}>Owner: </span>
            <strong>{deal.owner}</strong>
          </div>
          <div>
            <span style={{ color: '#6B778C' }}>Closing: </span>
            <strong>{deal.dueDate || 'not set'}</strong>
          </div>
          <div>
            <span style={{ color: '#6B778C' }}>Last update: </span>
            <strong style={{ color: deal.stalledReasons.length > 0 ? '#FF5630' : '#36B37E' }}>
              {deal.daysStalled} days ago
            </strong>
          </div>
        </div>
      </div>

      {deal.stalledReasons?.length > 0 && (
        <div style={{ marginBottom: '12px', fontSize: '13px', color: '#FF5630' }}>
          🕒 {deal.stalledReasons.join(' · ')}
        </div>
      )}

      {deal.blockers?.length > 0 && (
        <div style={{ marginBottom: '12px' }}>
          <strong style={{ fontSize: '13px', color: '#172B4D' }}>⛔ Blockers</strong>
          <ul style={{ margin: '6px 0 0 0', paddingLeft: '16px' }}>
            {deal.blockers.map((b, i) => (
              <li key={i} style={{ fontSize: '13px', color: '#FF5630', marginBottom: '4px' }}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      <div style={{ marginBottom: '12px', background: '#E3FCEF', borderRadius: '6px', padding: '10px' }}>
        <strong style={{ fontSize: '13px', color: '#006644' }}>→ Next Action</strong>
        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#006644' }}>{deal.nextAction}</p>
      </div>

      <div style={{ fontSize: '11px', color: '#97A0AF', borderTop: '1px solid #DFE1E6', paddingTop: '8px', marginTop: '8px' }}>
        Handoff: {deal.handoffStatus} · Last activity: {new Date(deal.lastActivity).toLocaleDateString()}
        <br />
        <em>{deal.dataLabel}: read from Jira as you.</em>
      </div>
      {linkedBlock}
    </div>
  );
}
