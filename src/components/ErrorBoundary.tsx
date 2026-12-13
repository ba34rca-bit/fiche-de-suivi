import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedMessage = error.message;
    try {
      const json = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (json && typeof json.error === 'string') {
        parsedMessage = `${json.operationType ? `${json.operationType}: ` : ''}${json.error}`;
      }
    } catch {
      // Keep original message
    }
    return { hasError: true, message: parsedMessage };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error caught by ErrorBoundary:', error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] px-6 py-12">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center">
            <div className="mx-auto w-11 h-11 rounded-lg bg-red-50 text-red-700 flex items-center justify-center mb-4">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900 mb-2">
              حدث خطأ غير متوقع · Une erreur est survenue
            </h1>
            <p className="text-sm text-slate-600 mb-5 break-words font-mono">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              إعادة تحميل الصفحة · Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
