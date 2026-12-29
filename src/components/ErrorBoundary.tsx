import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong. Please refresh the page and try again.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        message = parsed.error.includes('Missing or insufficient permissions')
          ? 'Your account does not have permission for that action. Please sign in and try again.'
          : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 180) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8F4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#DBE0D4] rounded-2xl p-8 text-center">
            <h1 className="text-xl font-bold text-[#172114] mb-2">Unable to continue</h1>
            <p className="text-sm text-[#495446] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#2A850E] hover:bg-[#216B0A] rounded-xl transition-colors cursor-pointer"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
