import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './Button';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
  onReset?: () => void;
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
      message: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured by boundary fallback UI without crashing parent workspace
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="flex h-full flex-col items-center justify-center gap-2 rounded-panel border border-status-error/30 bg-surface p-4 text-center"
        >
          <AlertTriangle className="h-5 w-5 text-status-error" />
          <p className="text-xs font-medium text-content-primary">
            {this.props.fallbackTitle ?? 'Panel failed to load'}
          </p>
          <p className="max-w-xs text-[11px] text-content-muted">{this.state.message}</p>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RotateCcw className="h-3 w-3" />}
            onClick={this.handleReset}
          >
            Retry
          </Button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="flex min-h-[280px] w-full flex-col items-center justify-center gap-3 bg-canvas p-6 text-center text-content-primary"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-status-error/30 bg-status-error/10 text-status-error">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="text-base font-semibold">
          {this.props.fallbackTitle ?? 'Something went wrong'}
        </h2>
        <p className="max-w-md text-xs text-content-secondary">{this.state.message}</p>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={this.handleReset}
          >
            Try Again
          </Button>
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload Page
          </Button>
        </div>
      </div>
    );
  }
}
