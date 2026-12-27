import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';
import { putRecord, saveSettings, wipeAllData } from '../lib/db';
import { DEFAULT_SETTINGS, type Task } from '../types';

beforeEach(async () => {
  await wipeAllData();
});

afterEach(() => {
  vi.useRealTimers();
});

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe('FocusView fake-timer completion, calibration safety & modal focus accessibility', () => {
  it('defaults confirmCal to false when a 2-minute starter block finishes on a 30-minute task', async () => {
    const task: Task = {
      id: 'task_essay',
      title: 'Write philosophy paper',
      category: 'study',
      status: 'active',
      effort: 'heavy',
      todaySlot: 'anchor',
      estimatedMinutes: 30,
      steps: [{ id: 's1', text: 'Open blank doc', done: false, minutesHint: 1, isStartHere: true }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Write philosophy paper/i);

    fireEvent.click(screen.getByRole('button', { name: /Just start \(2 min\)/i }));
    const dialog = await screen.findByRole('dialog');

    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: /Just 2 minutes on this step/i }));
    await flushMicrotasks();

    await act(async () => {
      vi.advanceTimersByTime(121_000);
    });
    await flushMicrotasks();

    expect(screen.getByText(/Nice pause — how did time compare\?/i)).toBeInTheDocument();
    const calCheckbox = screen.getByLabelText(/Use this pair to gently calibrate/i) as HTMLInputElement;
    expect(calCheckbox.checked).toBe(false);
    expect(screen.getByText(/2-minute starter blocks are left out by default/i)).toBeInTheDocument();
  });

  it('triggers quiet pacing check-in, completes a 10m focus block, and logs confirmed calibration', async () => {
    const task: Task = {
      id: 'task_read',
      title: 'Read chapter 3 notes',
      category: 'study',
      status: 'active',
      effort: 'medium',
      todaySlot: 'anchor',
      estimatedMinutes: 10,
      steps: [
        { id: 's1', text: 'Skim headings', done: false },
        { id: 's2', text: 'Write summary', done: false },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 5, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Read chapter 3 notes/i);

    fireEvent.click(screen.getByRole('button', { name: /Just start \(2 min\)/i }));
    const dialog = await screen.findByRole('dialog');

    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: /Try a 10-minute gentle block/i }));
    await flushMicrotasks();

    // Advance 5m01s -> check-in status card appears.
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    expect(screen.getByText(/Gentle check-in: still on this step/i)).toBeInTheDocument();

    // Advance remaining 5m01s -> finish & calibration card appears with checkbox checked.
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();

    const calCheckbox = screen.getByLabelText(/Use this pair to gently calibrate/i) as HTMLInputElement;
    expect(calCheckbox.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Save session/i }));
    await flushMicrotasks();

    expect(screen.getByText(/10m vs 10m/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent sessions/i)).toBeInTheDocument();
    expect(screen.getByText(/study \(1 logged\)/i)).toBeInTheDocument();
  });

  it('closes GettingStartedModal and QuickCaptureModal on Escape and restores trigger focus', async () => {
    const task: Task = {
      id: 'task_esc',
      title: 'Sort mail',
      category: 'admin',
      status: 'active',
      effort: 'light',
      todaySlot: 'anchor',
      estimatedMinutes: 5,
      steps: [{ id: 's1', text: 'Open top envelope', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, hasDismissedDemoHint: true });

    render(<App />);
    const startBtn = await screen.findByRole('button', { name: /Just start \(2 min\)/i });
    startBtn.focus();
    fireEvent.click(startBtn);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(startBtn);

    const qcTrigger = screen.getAllByRole('button', { name: /Quick capture/i })[0];
    qcTrigger.focus();
    fireEvent.click(qcTrigger);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(qcTrigger);
  });

  it('keeps an active focus timer alive across tab switches with an indicator linking back to Focus', async () => {
    const task: Task = {
      id: 'task_persist',
      title: 'Outline thesis intro',
      category: 'study',
      status: 'active',
      effort: 'medium',
      todaySlot: 'anchor',
      estimatedMinutes: 10,
      steps: [{ id: 's1', text: 'Write 3 bullet points', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Outline thesis intro/i);

    fireEvent.click(screen.getByRole('button', { name: /Just start \(2 min\)/i }));
    const dialog = await screen.findByRole('dialog');

    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: /Try a 10-minute gentle block/i }));
    await flushMicrotasks();

    // Let 2 minutes pass on Focus.
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    await flushMicrotasks();

    // Navigate away to Today and Routines; timer keeps ticking and indicator links back to Focus.
    fireEvent.click(screen.getAllByRole('button', { name: /^Today$/i })[0]);
    await flushMicrotasks();

    const indicatorRunning = screen.getAllByRole('button', {
      name: /Focus timer running, 8:00 remaining/i,
    })[0];
    expect(indicatorRunning).toBeInTheDocument();

    // Let 3 more minutes pass while on Today.
    await act(async () => {
      vi.advanceTimersByTime(180_000);
    });
    await flushMicrotasks();
    expect(
      screen.getAllByRole('button', { name: /Focus timer running, 5:00 remaining/i })[0],
    ).toBeInTheDocument();

    // Finish the timer while away on Today -> indicator transitions to finished state.
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    const indicatorDone = screen.getAllByRole('button', {
      name: /Focus timer finished — return to Focus/i,
    })[0];
    fireEvent.click(indicatorDone);
    await flushMicrotasks();

    expect(screen.getByRole('heading', { name: /Focus & Time/i })).toBeInTheDocument();
    expect(screen.getByText(/Nice pause — how did time compare\?/i)).toBeInTheDocument();
  });

  it('supports custom 1-minute timers cleanly in the finish calibration card', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });
    render(<App />);
    await screen.findByRole('heading', { level: 1 });

    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const customInput = await screen.findByLabelText(/Custom minutes/i);
    fireEvent.change(customInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^Set$/i }));

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    await flushMicrotasks();

    const guessInput = screen.getByLabelText(/Original guess \(min\)/i) as HTMLInputElement;
    expect(guessInput.min).toBe('1');
    expect(guessInput.value).toBe('1');
  });

  it('resets an active timer on deleteAllUserData and on loadSampleScenarios', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });
    render(<App />);
    await screen.findByRole('heading', { level: 1 });

    // Start a running timer and switch to Settings.
    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const startBtn = await screen.findByRole('button', { name: /Start timer/i });
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(startBtn);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flushMicrotasks();

    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]);
    await flushMicrotasks();
    expect(screen.getAllByRole('button', { name: /Focus timer running, 9:00 remaining/i })[0]).toBeInTheDocument();

    // Wipe all data -> running timer and indicator reset immediately.
    fireEvent.click(screen.getByRole('button', { name: /Delete all data/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm wipe/i }));
    expect(await screen.findByText(/All local data deleted/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Focus timer running/i })).not.toBeInTheDocument();
    });

    // Start again, then load sample scenarios -> timer resets cleanly.
    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Start timer/i }));
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flushMicrotasks();
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]);
    await flushMicrotasks();
    expect(screen.getAllByRole('button', { name: /Focus timer running, 9:00 remaining/i })[0]).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Load sample scenarios/i }));
    expect(await screen.findByText(/Loaded sample scenarios/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Focus timer running/i })).not.toBeInTheDocument();
    });
  });

  it('survives deleting the bound task mid-session and clears parkedInSession when restarting after completion', async () => {
    const task: Task = {
      id: 'task_bound',
      title: 'Temporary task',
      category: 'admin',
      status: 'active',
      effort: 'light',
      todaySlot: 'anchor',
      estimatedMinutes: 2,
      steps: [{ id: 's1', text: 'First step', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Temporary task/i);

    fireEvent.click(screen.getByRole('button', { name: /Just start \(2 min\)/i }));
    const dialog = await screen.findByRole('dialog');
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(within(dialog).getByRole('button', { name: /Just 2 minutes on this step/i }));
    await screen.findByRole('heading', { name: /Focus & Time/i });

    // Park 1 thought during session 1.
    const scratch = screen.getByLabelText(/Distraction scratchpad/i);
    fireEvent.change(scratch, { target: { value: 'Buy pens' } });
    fireEvent.click(screen.getByRole('button', { name: /^Park$/i }));
    expect(await screen.findByText(/1 parked this session/i)).toBeInTheDocument();

    // Navigate to Tasks and delete the bound task while the timer is still running.
    fireEvent.click(screen.getAllByRole('button', { name: /^Tasks$/i })[0]);
    const deleteBtn = await screen.findByRole('button', { name: /Delete task "Temporary task"/i });
    fireEvent.click(deleteBtn);
    await flushMicrotasks(12);

    // Timer is still alive and returning to Focus shows Freeform quiet session (no dangling taskId).
    const runningBtn = await screen.findAllByRole('button', { name: /Focus timer running/i });
    fireEvent.click(runningBtn[0]);
    const select = (await screen.findByLabelText(/Choose task for focus session/i)) as HTMLSelectElement;
    expect(select.value).toBe('');

    // Let session 1 finish, then restart directly with Start timer -> parked count resets to 0.
    await act(async () => {
      vi.advanceTimersByTime(125_000);
    });
    expect(await screen.findByText(/Nice pause — how did time compare\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await flushMicrotasks();
    expect(screen.queryByText(/1 parked this session/i)).not.toBeInTheDocument();
  });

  it('does not fetch /api/health when opening Settings in default local mode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await saveSettings({ ...DEFAULT_SETTINGS, aiMode: 'local', hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByRole('heading', { level: 1 });
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]);
    await screen.findByText(/AI assistant & transparency/i);

    const healthCalls = fetchSpy.mock.calls.filter(([url]) => String(url).includes('/api/health'));
    expect(healthCalls).toHaveLength(0);
    fetchSpy.mockRestore();
  });
});
