import { routeFirestoreRequest } from '../services/dataRouter';
import { fsGetMonthlyReport, fsGetPatientProfile } from '../services/firestoreRepo';
import { auth } from '../firebase';

export type DataMode = 'server' | 'firestore';

// Session token lives strictly in JS memory — never stored in localStorage or sessionStorage.
let memoryToken: string | null = null;
let dataMode: DataMode = 'server';
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setDataMode(mode: DataMode): void {
  dataMode = mode;
}

export function getDataMode(): DataMode {
  return dataMode;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  // Route data requests to Cloud Firestore when signed in via Google
  if (
    dataMode === 'firestore' &&
    !path.startsWith('/api/auth/') &&
    !path.startsWith('/api/health') &&
    !path.startsWith('/api/reports/render/')
  ) {
    return (await routeFirestoreRequest(path, options)) as T;
  }

  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401 && onUnauthorizedHandler && !path.includes('/auth/login')) {
    onUnauthorizedHandler();
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (data?.error) message = data.error;
    } else if (res.status === 404 && path.startsWith('/api/')) {
      message =
        'The backend API (/api) was not found (404). Make sure MedMinder is running via the single Node.js + Express server ("npm run dev" or "npm start"), not as a static site.';
    }
    throw new ApiError(message, res.status);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as T;
}

export async function fetchAuthenticatedBlobUrl(path: string): Promise<string> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    throw new ApiError('Failed to load file.', res.status);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadAuthenticatedFile(path: string, fallbackFilename: string): Promise<void> {
  // In Firestore mode, fetch records from Firestore and ask Express PDFKit endpoint to render PDF
  if (dataMode === 'firestore') {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    const patientPdfMatch = path.match(/^\/api\/reports\/patient\/([^/]+)\/pdf$/);
    if (patientPdfMatch) {
      const profile = await fsGetPatientProfile(patientPdfMatch[1]);
      const res = await fetch('/api/reports/render/patient-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ profile }),
      });
      if (!res.ok) throw new ApiError('Unable to generate PDF report.', res.status);
      triggerBlobDownload(await res.blob(), `MedMinder_Patient_History_${profile.patient.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
      return;
    }

    if (path.startsWith('/api/reports/monthly/pdf')) {
      const url = new URL(path, 'http://local');
      const month = url.searchParams.get('month') || getTodayLocalIso().slice(0, 7);
      const patientId = url.searchParams.get('patientId') || undefined;
      const report = await fsGetMonthlyReport(month, patientId);
      const res = await fetch('/api/reports/render/monthly-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ report, scopeLabel: patientId ? 'Selected resident' : 'All accessible residents' }),
      });
      if (!res.ok) throw new ApiError('Unable to generate monthly PDF report.', res.status);
      triggerBlobDownload(await res.blob(), `MedMinder_Monthly_Report_${month}.pdf`);
      return;
    }

    throw new ApiError('File downloads are available for PDF reports in Cloud Firestore mode.', 400);
  }

  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    let message = 'Unable to download file.';
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // Keep fallback message
    }
    throw new ApiError(message, res.status);
  }
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackFilename;
  triggerBlobDownload(await res.blob(), filename);
}

export function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateDisplay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTimeDisplay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const target = new Date(`${iso}T00:00:00`);
  const today = new Date(`${getTodayLocalIso()}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}
