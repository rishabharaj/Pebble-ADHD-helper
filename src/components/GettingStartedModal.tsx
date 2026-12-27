import React, { useRef } from 'react';
import { Play, Sparkles, X } from 'lucide-react';
import type { Task } from '../types';
import { usePebble } from '../context/PebbleContext';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Button } from './ui/Primitives';

interface GettingStartedModalProps {
  task: Task | null;
  onClose: () => void;
}

export const GettingStartedModal: React.FC<GettingStartedModalProps> = ({ task, onClose }) => {
  const { startFocusForTask } = usePebble();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const startBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus(Boolean(task), dialogRef, onClose, startBtnRef);

  if (!task) return null;

  const firstUncheckedIdx = Math.max(
    0,
    task.steps.findIndex((s) => !s.done),
  );
  const startStep = task.steps[firstUncheckedIdx];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(15, 20, 18, 0.48)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gs-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl p-6 shadow-xl space-y-5"
        style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
              Getting started mode
            </p>
            <h2 id="gs-title" className="text-lg font-semibold leading-snug">
              You don’t need to finish it all.
            </h2>
          </div>
          <Button variant="ghost" size="sm" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>

        <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Just cross the starting line on:
          </p>
          <p className="font-medium text-sm">{task.title}</p>
          {startStep ? (
            <p className="text-sm pt-2" style={{ color: 'var(--accent)' }}>
              <span className="font-medium">Only step #{firstUncheckedIdx + 1}:</span> {startStep.text}
            </p>
          ) : (
            <p className="text-sm pt-2" style={{ color: 'var(--accent)' }}>
              Just open it and spend 2 low-pressure minutes looking at it.
            </p>
          )}
        </div>

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          When the timer ends, stopping is completely allowed — even 2 minutes breaks task freeze.
        </p>

        <div className="flex flex-col gap-2">
          <Button
            ref={startBtnRef}
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              onClose();
              startFocusForTask(task, { minutes: 2, mode: 'starter', stepIndex: firstUncheckedIdx });
            }}
          >
            <Sparkles size={17} />
            Just 2 minutes on this step
          </Button>
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => {
              onClose();
              startFocusForTask(task, { minutes: 10, mode: 'focus', stepIndex: firstUncheckedIdx });
            }}
          >
            <Play size={16} />
            Try a 10-minute gentle block
          </Button>
        </div>
      </div>
    </div>
  );
};
