import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, History, Trash2, Lock } from 'lucide-react';
import ResultsDashboard from '../analyze/components/ResultsDashboard';
import {
  getHistory, getHistoryEntry, removeHistoryEntry, clearHistory, MAX_HISTORY_ENTRIES,
} from '../../shared/services/history';
import type { HistoryEntry } from '../../shared/services/history';

function scoreColor(score: number): string {
  if (score >= 85) return '#10b981';
  if (score >= 70) return '#7c6af7';
  if (score >= 50) return '#f59e0b';
  return '#f43f5e';
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--surface-0)', minHeight: '100vh', padding: '32px 0' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 24px' }}>{children}</div>
    </div>
  );
}

/** One saved analysis, reopened in the normal results dashboard. */
function HistoryDetail({ id }: { id: string }) {
  const entry = getHistoryEntry(id);

  return (
    <PageShell>
      <Link to="/history" style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 20,
        fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textDecoration: 'none',
      }}>
        <ArrowLeft size={13} /> Back to history
      </Link>

      {!entry ? (
        <div className="card" style={{ padding: 24, fontSize: 13, color: 'var(--text-secondary)' }}>
          This analysis is no longer saved in this browser.
        </div>
      ) : !entry.fullResult ? (
        <div className="card" style={{ padding: 24, fontSize: 13, color: 'var(--text-secondary)' }}>
          Only a summary of this analysis was kept (browser storage was full).
          Health score {entry.healthScore}/100, {entry.tablesFound} tables, {entry.issuesCount} issues.
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
            Analyzed {formatDate(entry.timestamp)} · {entry.dialect}
            {entry.analysisMode === 'strict' ? ' · strict mode' : ''}
          </div>
          <ResultsDashboard result={entry.fullResult} />
        </>
      )}
    </PageShell>
  );
}

/** List of this browser's saved analyses. */
function HistoryList() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<HistoryEntry[]>(() => getHistory());

  const handleRemove = (id: string) => {
    removeHistoryEntry(id);
    setEntries(getHistory());
  };

  const handleClear = () => {
    if (!window.confirm('Delete all saved analyses from this browser?')) return;
    clearHistory();
    setEntries([]);
  };

  return (
    <PageShell>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: 'rgba(124,106,247,0.12)', border: '1px solid rgba(124,106,247,0.2)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <History size={15} color="#7c6af7" />
          </div>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-strong)', letterSpacing: '-0.02em' }}>
            History
          </h1>
        </div>
        {entries.length > 0 && (
          <button onClick={handleClear} className="btn-secondary" style={{
            display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
          }}>
            <Trash2 size={12} /> Clear all
          </button>
        )}
      </div>

      <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 24px 42px' }}>
        <Lock size={11} /> Saved only in this browser, never on our server. The last {MAX_HISTORY_ENTRIES} analyses are kept.
      </p>

      {entries.length === 0 ? (
        <div className="card" style={{ padding: 32, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14 }}>
            No saved analyses yet.
          </div>
          <Link to="/analyze" className="btn-primary" style={{ textDecoration: 'none', fontSize: 12 }}>
            Analyze a schema
          </Link>
        </div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {entries.map(e => (
            <li key={e.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'stretch' }}>
                <button
                  onClick={() => navigate(`/history/${e.id}`)}
                  aria-label={`Open analysis from ${formatDate(e.timestamp)}`}
                  style={{
                    flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 16,
                    padding: '14px 16px', background: 'transparent', border: 'none',
                    cursor: 'pointer', textAlign: 'left', color: 'inherit',
                  }}>
                  <div style={{
                    flexShrink: 0, width: 48, textAlign: 'center',
                    fontSize: 20, fontWeight: 800, color: scoreColor(e.healthScore),
                  }}>
                    {e.healthScore}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                      {formatDate(e.timestamp)} · {e.dialect}
                      {e.analysisMode === 'strict' ? ' · strict' : ''}
                      {' · '}{e.tablesFound} tables · {e.issuesCount} issues
                    </div>
                    <code style={{
                      display: 'block', fontSize: 11, color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {e.sqlPreview.replace(/\s+/g, ' ')}
                    </code>
                  </div>
                </button>
                <button
                  onClick={() => handleRemove(e.id)}
                  aria-label="Delete this analysis"
                  title="Delete"
                  style={{
                    flexShrink: 0, padding: '0 16px', background: 'transparent',
                    border: 'none', borderLeft: '1px solid var(--border)',
                    color: 'var(--text-muted)', cursor: 'pointer',
                  }}>
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}

export default function HistoryPage() {
  const { id } = useParams<{ id: string }>();
  return id ? <HistoryDetail id={id} /> : <HistoryList />;
}
