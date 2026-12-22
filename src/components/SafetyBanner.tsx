import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { AllergyWarning, PatientAllergy, SeverityLevel } from '../types';

interface SafetyBannerProps {
  allergies: PatientAllergy[];
  diseases: Array<{ id: string; name: string; severity: SeverityLevel }>;
  allergyWarnings?: AllergyWarning[];
  compact?: boolean;
}

export function SafetyBanner({ allergies, diseases, allergyWarnings = [], compact = false }: SafetyBannerProps) {
  const hasAllergies = allergies.length > 0;
  const hasWarnings = allergyWarnings.length > 0;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {hasWarnings && (
        <div
          role="alert"
          className="rounded-xl border border-status-alert-border bg-status-alert-bg px-4 py-3 text-status-alert"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-sm">Allergy Conflict Warning</p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {allergyWarnings.map((w) => (
                  <li key={w.allergyId}>
                    {w.reason} ({w.severity} severity{w.reaction ? ` — ${w.reaction}` : ''})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div
        className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm ${
          hasAllergies
            ? 'border-status-alert-border bg-status-alert-bg/60 text-ink'
            : 'border-line bg-cream-soft text-ink-muted'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          {hasAllergies && <AlertTriangle className="h-4 w-4 text-status-alert shrink-0 mt-0.5" aria-hidden="true" />}
          <span className={hasAllergies ? 'font-semibold text-status-alert shrink-0' : 'font-semibold text-ink-muted shrink-0'}>
            Allergies:
          </span>
          <span className="text-ink">
            {hasAllergies
              ? allergies.map((a) => `${a.allergen} (${a.severity})`).join(' · ')
              : 'None recorded'}
          </span>
        </div>

        <div className="flex items-start gap-2 min-w-0">
          <span className="font-semibold text-teal-deep shrink-0">Conditions:</span>
          <span className="text-ink">
            {diseases.length > 0
              ? diseases.map((d) => `${d.name} (${d.severity})`).join(' · ')
              : 'None recorded'}
          </span>
        </div>
      </div>
    </div>
  );
}
