import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { DoseStatus, SeverityLevel } from '../types';

export function DoseStatusLabel({ status }: { status: 'Pending' | DoseStatus }) {
  if (status === 'Given') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-status-given bg-status-given-bg border border-status-given-border px-2.5 py-1 rounded-md whitespace-nowrap">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        Given
      </span>
    );
  }
  if (status === 'Missed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-status-alert bg-status-alert-bg border border-status-alert-border px-2.5 py-1 rounded-md whitespace-nowrap">
        <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        Missed
      </span>
    );
  }
  if (status === 'Refused') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-status-alert bg-status-alert-bg border border-status-alert-border px-2.5 py-1 rounded-md whitespace-nowrap">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        Refused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-status-pending bg-status-pending-bg border border-status-pending-border px-2.5 py-1 rounded-md whitespace-nowrap">
      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
      Pending
    </span>
  );
}

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  const tone =
    severity === 'Severe'
      ? 'text-status-alert font-semibold'
      : severity === 'Moderate'
        ? 'text-status-pending font-semibold'
        : 'text-status-given font-medium';
  return <span className={`text-sm ${tone}`}>{severity}</span>;
}

export function ActiveText({ active, activeLabel = 'Active', inactiveLabel = 'Inactive' }: {
  active: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}) {
  return (
    <span className={`text-sm font-semibold ${active ? 'text-status-given' : 'text-ink-subtle'}`}>
      {active ? activeLabel : inactiveLabel}
    </span>
  );
}
