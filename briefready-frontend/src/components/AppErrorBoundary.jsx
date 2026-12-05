import React from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';

/**
 * Production top-level Error Boundary so unexpected client errors show a clean
 * obsidian recovery screen instead of a blank screen.
 */
export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected workspace rendering error.' };
  }

  componentDidCatch(error, info) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('[BriefReady ErrorBoundary]', error, info);
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="grid min-h-screen place-items-center bg-[#080809] p-6 text-[#F5F5F7]">
        <div className="w-full max-w-md rounded-2xl border border-[#2E2E37] bg-[#17171C] p-7 text-center shadow-2xl">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[#F21D36]/15 text-[#FF6678]">
            <AlertOctagon className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-lg font-semibold tracking-tight">Something went wrong</h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[#B0B0BC]">
            {this.state.message}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#F21D36] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#FF324B]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload workspace
            </button>
            <a
              href="/"
              className="inline-flex items-center rounded-xl border border-[#2E2E37] bg-[#202027] px-4 py-2 text-xs font-medium text-[#F5F5F7] transition hover:border-[#F21D36]/50"
            >
              Back to Home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
