import React from 'react';
import { Button, Card } from './ui/Primitives';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): State {
    return { hasError: true, message: err.message || 'Something unexpected happened.' };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-dvh flex items-center justify-center p-6" style={{ backgroundColor: 'var(--bg)' }}>
        <Card className="max-w-md space-y-4">
          <h1 className="type-heading">Something hiccuped — your data is safe.</h1>
          <p className="type-body" style={{ color: 'var(--text-muted)' }}>
            {this.state.message}
          </p>
          <Button
            variant="primary"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
          >
            Reload Pebble
          </Button>
        </Card>
      </div>
    );
  }
}
