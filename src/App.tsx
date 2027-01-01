import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { PebbleProvider, usePebble } from './context/PebbleContext';
import { CloudSyncProvider } from './context/CloudSyncContext';
import { FocusTimerProvider } from './context/FocusTimerContext';
import { TodayView } from './views/TodayView';
import { CaptureView } from './views/CaptureView';
import { TasksView } from './views/TasksView';
import { FocusView } from './views/FocusView';
import { RoutinesView } from './views/RoutinesView';
import { SettingsView } from './views/SettingsView';

const ActiveRoute: React.FC = () => {
  const { loaded, loadError, view } = usePebble();

  if (!loaded) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4">
        <p className="type-body" style={{ color: 'var(--text-muted)' }}>
          Opening your calm workspace...
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-md mx-auto mt-16 pebble-surface p-6 space-y-2">
        <h1 className="type-heading">Local storage unavailable</h1>
        <p className="type-body" style={{ color: 'var(--text-muted)' }}>
          {loadError}. Try exiting strict private-browsing storage restrictions or reloading.
        </p>
      </div>
    );
  }

  switch (view) {
    case 'today':
      return <TodayView />;
    case 'capture':
      return <CaptureView />;
    case 'tasks':
      return <TasksView />;
    case 'focus':
      return <FocusView />;
    case 'routines':
      return <RoutinesView />;
    case 'settings':
      return <SettingsView />;
  }
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <PebbleProvider>
      <CloudSyncProvider>
        <FocusTimerProvider>
          <AppShell>
            <ActiveRoute />
          </AppShell>
          <QuickCaptureModal />
        </FocusTimerProvider>
      </CloudSyncProvider>
    </PebbleProvider>
  </ErrorBoundary>
);

export default App;
