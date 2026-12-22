import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiRequest, formatDateTimeDisplay } from '../api/client';
import type { AuditLog } from '../types';

interface AuditLogPageProps {
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function AuditLogPage({ onToast }: AuditLogPageProps) {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [entityType, setEntityType] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '200' });
      if (entityType !== 'all') qs.set('entityType', entityType);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<{ logs: AuditLog[] }>(`/api/audit-logs?${qs.toString()}`);
      setLogs(res.logs);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load audit log.');
    } finally {
      setLoading(false);
    }
  }, [entityType, search, onToast]);

  useEffect(() => {
    const timer = window.setTimeout(load, 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md min-w-[220px]">
          <Search className="h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, action, or summary..."
            className="w-full h-11 rounded-xl border border-line-strong bg-surface pl-10 pr-4 text-[15px]"
          />
        </div>

        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          aria-label="Filter by record category"
          className="h-11 rounded-xl border border-line-strong bg-surface px-4 text-[15px]"
        >
          <option value="all">All categories</option>
          <option value="dose">Doses</option>
          <option value="patient">Residents</option>
          <option value="medicine">Medicines</option>
          <option value="allergy">Allergies</option>
          <option value="disease">Conditions &amp; Reports</option>
          <option value="caretaker">Caretakers</option>
          <option value="doctor">Doctors</option>
          <option value="report">PDF Exports</option>
          <option value="session">Sign-ins</option>
        </select>
      </div>

      <div className="rounded-2xl bg-surface border border-line overflow-hidden">
        {loading ? (
          <div className="h-64 animate-pulse bg-cream-soft/50" />
        ) : logs.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-muted">No matching audit entries found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3.5 px-6 font-semibold">Timestamp</th>
                  <th className="py-3.5 px-4 font-semibold">User</th>
                  <th className="py-3.5 px-4 font-semibold">Action</th>
                  <th className="py-3.5 px-6 font-semibold">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-cream-soft/60">
                    <td className="py-3.5 px-6 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                      {formatDateTimeDisplay(entry.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-semibold text-ink">{entry.userName}</span>
                      <span className="block text-xs text-ink-subtle capitalize">{entry.userRole}</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-teal-deep whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-3.5 px-6 text-ink">
                      {entry.summary}
                      {entry.details && Object.keys(entry.details).length > 0 && (
                        <p className="text-xs text-ink-subtle mt-0.5">
                          {Object.entries(entry.details)
                            .filter(([, v]) => v !== undefined && v !== '')
                            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
                            .join(' · ')}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
