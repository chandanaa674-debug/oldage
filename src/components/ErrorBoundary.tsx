import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    if (readable.startsWith('{') && readable.includes('operationType')) {
      try {
        const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
        readable = `Database access error (${parsed.operationType || 'request'} on ${parsed.path || 'record'}): ${parsed.error || 'Permission denied'}`;
      } catch {
        // Keep raw message
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MedMinder UI Error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-cream flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl bg-surface border border-status-alert-border p-8 text-center space-y-4">
            <AlertTriangle className="h-10 w-10 text-status-alert mx-auto" aria-hidden="true" />
            <h1 className="font-display text-2xl font-semibold text-ink">Something went wrong</h1>
            <p className="text-sm text-ink-muted break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-11 px-5 rounded-xl bg-teal-brand text-white font-semibold text-sm hover:bg-teal-hover inline-flex items-center gap-2"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Reload MedMinder
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
