import { AlertTriangle } from 'lucide-react';

export default function AnalysisVersionNotice() {
  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 10,
      padding: '10px 14px', borderRadius: 8,
      background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.25)',
    }}>
      <AlertTriangle size={14} color="#f59e0b" style={{ marginTop: 1, flexShrink: 0 }} />
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
        <span style={{ color: '#f59e0b', fontWeight: 600 }}>Caution: </span>
        This analysis is powered by our <span style={{ fontWeight: 600 }}>version 1 analysis engine</span>. Findings and
        suggestions should be reviewed manually before applying.
      </p>
    </div>
  );
}
