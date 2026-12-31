import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep minimal diagnostic info in console for troubleshooting
    console.error('Portal ErrorBoundary caught error:', error, info.componentStack);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F6FA] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm p-6 text-center">
            <h1 className="text-lg font-bold text-[#0F2A4A]">
              पेज लोड करने में समस्या आई / Something went wrong
            </h1>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              कृपया पुनः प्रयास करें। यदि समस्या बनी रहे, तो ब्राउज़र पेज को रीफ़्रेश करें।
            </p>
            {this.state.message && (
              <p className="mt-3 text-[11px] font-mono bg-slate-100 text-slate-700 rounded p-2 break-words">
                {this.state.message}
              </p>
            )}
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#163A66]"
              >
                पुनः प्रयास करें (Retry)
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Refresh
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
