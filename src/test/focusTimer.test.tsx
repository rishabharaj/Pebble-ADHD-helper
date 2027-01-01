import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

describe('FocusView quiet mode, 1-tap start, wrap-up calibration & modal accessibility', () => {
  it('launches a 2-minute starter directly in 1 tap (no modal gate) and skips calibration homework', async () => {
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

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /^Start 2 min$/i }));
    await flushMicrotasks();

    // No modal gate; lands directly in Quiet running Focus Mode (controls hidden until Adjust).
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Focus & Time/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Choose task for focus session/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Time reality history/i)).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(121_000);
    });
    await flushMicrotasks();

    // Starter blocks celebrate starting without asking calibration homework.
    expect(screen.getByText(/You crossed the starting line/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Original guess \(min\)/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Keep going \(5m\)/i })).toBeInTheDocument();
  });

  it('supports 1-tap wrap-up calibration (Took longer) and reveals history only on request', async () => {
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

    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const taskSelect = await screen.findByLabelText(/Choose task for focus session/i);
    fireEvent.change(taskSelect, { target: { value: 'task_read' } });

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /^10m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await flushMicrotasks();

    // 5m01s -> quiet check-in appears.
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    expect(screen.getByText(/Gentle check-in: still on this step/i)).toBeInTheDocument();

    // 10m -> 1-tap wrap-up card appears.
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    expect(screen.getByText(/Nice pause — how did that time feel\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Took longer/i }));
    await flushMicrotasks();

    // History starts collapsed; opening shows logged calibrated session.
    fireEvent.click(screen.getByRole('button', { name: /Time reality history/i }));
    expect(screen.getByText(/study \(1 logged\)/i)).toBeInTheDocument();
    expect(screen.getByText(/15m vs 10m/i)).toBeInTheDocument();
  });

  it('closes QuickCaptureModal on Escape and restores trigger focus', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByRole('heading', { level: 1 });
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

    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const taskSelect = await screen.findByLabelText(/Choose task for focus session/i);
    fireEvent.change(taskSelect, { target: { value: 'task_persist' } });

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /^10m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await flushMicrotasks();

    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    await flushMicrotasks();

    fireEvent.click(screen.getAllByRole('button', { name: /^Today$/i })[0]);
    await flushMicrotasks();

    expect(
      screen.getAllByRole('button', { name: /Focus timer running, 8:00 remaining/i })[0],
    ).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(180_000);
    });
    await flushMicrotasks();
    expect(
      screen.getAllByRole('button', { name: /Focus timer running, 5:00 remaining/i })[0],
    ).toBeInTheDocument();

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
    expect(screen.getByText(/Nice pause — how did that time feel\?/i)).toBeInTheDocument();
  });

  it('supports custom 1-minute timers cleanly via Adjust minutes', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });
    render(<App />);
    await screen.findByRole('heading', { level: 1 });

    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const customInput = await screen.findByLabelText(/Custom minutes/i);
    fireEvent.change(customInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^Set$/i }));

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    await flushMicrotasks();

    fireEvent.click(screen.getByRole('button', { name: /Adjust minutes/i }));
    const guessInput = screen.getByLabelText(/Original guess \(min\)/i) as HTMLInputElement;
    expect(guessInput.min).toBe('1');
    expect(guessInput.value).toBe('1');
  });

  it('resets an active timer on deleteAllUserData and on loadSampleScenarios', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });
    render(<App />);
    await screen.findByRole('heading', { level: 1 });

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

    fireEvent.click(screen.getByRole('button', { name: /Delete all data/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm wipe/i }));
    expect(await screen.findByText(/All local data deleted/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Focus timer running/i })).not.toBeInTheDocument();
    });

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

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /^Start 2 min$/i }));
    await screen.findByRole('heading', { name: /Focus & Time/i });

    const scratch = screen.getByLabelText(/Distraction scratchpad/i);
    fireEvent.change(scratch, { target: { value: 'Buy pens' } });
    fireEvent.click(screen.getByRole('button', { name: /^Park$/i }));
    expect(await screen.findByText(/1 parked this session/i)).toBeInTheDocument();

    // Delete the bound task mid-session.
    fireEvent.click(screen.getAllByRole('button', { name: /^Tasks$/i })[0]);
    const expandBtn = await screen.findByRole('button', { name: /Expand steps for Temporary task/i });
    fireEvent.click(expandBtn);
    const deleteBtn = await screen.findByRole('button', { name: /Delete task "Temporary task"/i });
    fireEvent.click(deleteBtn);
    await flushMicrotasks(12);

    // Return to Focus -> reveal Adjust controls to inspect task selector (dangling ID cleared).
    const runningBtn = await screen.findAllByRole('button', { name: /Focus timer running/i });
    fireEvent.click(runningBtn[0]);
    fireEvent.click(await screen.findByRole('button', { name: /^Adjust$/i }));
    const select = (await screen.findByLabelText(/Choose task for focus session/i)) as HTMLSelectElement;
    expect(select.value).toBe('');

    // Finish starter session, then restart -> parked count resets to 0.
    await act(async () => {
      vi.advanceTimersByTime(125_000);
    });
    expect(await screen.findByText(/You crossed the starting line/i)).toBeInTheDocument();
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

  it('dismisses resumed breadcrumb on 1-tap wrap-up, updates document.title, and supports in-flow breakdown & completion', async () => {
    const db = await import('../lib/db');
    const task: Task = {
      id: 'task_stepless',
      title: 'Draft project retrospective',
      category: 'work',
      status: 'active',
      effort: 'medium',
      todaySlot: 'anchor',
      estimatedMinutes: 10,
      steps: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await putRecord('breadcrumbs', {
      id: 'crumb_active',
      taskId: 'task_stepless',
      taskTitle: 'Draft project retrospective',
      stepIndex: 0,
      whereStopped: 'Stuck on blank page',
      nextMicroStep: 'Write 1 headline',
      pausedAt: new Date().toISOString(),
      active: true,
    });
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Saved spot/i);

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /Resume in 1 tap/i }));
    await flushMicrotasks();

    // Document title reflects live countdown while running.
    expect(document.title).toMatch(/\d+:\d{2} · Pebble/);

    // Stepless task shows in-flow breakdown action right inside FocusView.
    fireEvent.click(screen.getByRole('button', { name: /Stuck\? Break into tiny steps/i }));
    await flushMicrotasks(12);
    expect(screen.getByText(/1\/\d+/)).toBeInTheDocument();

    // Advance timer to finish and tap "About right" -> breadcrumb dismissed & title restored.
    await act(async () => {
      vi.advanceTimersByTime(601_000);
    });
    await flushMicrotasks();
    expect(document.title).toBe('Time’s up · Pebble');

    fireEvent.click(screen.getByRole('button', { name: /About right/i }));
    await flushMicrotasks(12);
    expect(document.title).toBe('Pebble — One small step at a time');
    const loaded = await db.loadAllData();
    expect(loaded.breadcrumbs.find((b) => b.id === 'crumb_active')?.active).toBe(false);
    expect(loaded.focusSessions).toHaveLength(1);
    expect(screen.getByText(/10:00/)).toBeInTheDocument();
  });

  it('hides Pause & save spot on idle freeform Focus and offers Mark task done once all steps are checked', async () => {
    const task: Task = {
      id: 'task_one_step',
      title: 'Send thank-you note',
      category: 'admin',
      status: 'active',
      effort: 'light',
      todaySlot: 'anchor',
      estimatedMinutes: 5,
      steps: [{ id: 'only_s1', text: 'Send quick reply', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', task);
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findByText(/Send thank-you note/i);

    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    expect(await screen.findByRole('heading', { name: /Focus & Time/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pause & save spot/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Choose task for focus session/i), {
      target: { value: 'task_one_step' },
    });
    expect(screen.getByRole('button', { name: /Pause & save spot/i })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Complete step "Send quick reply"/i));
    expect(await screen.findByRole('button', { name: /Mark task done/i })).toBeInTheDocument();
  });

  it('resets tick anchor when launching another task mid-run, clears crumb on manual switch, skips freeform calibration, and starts Keep going (5m) cleanly', async () => {
    const db = await import('../lib/db');
    const taskA: Task = {
      id: 'task_a',
      title: 'Long report',
      category: 'work',
      status: 'active',
      effort: 'heavy',
      todaySlot: 'anchor',
      estimatedMinutes: 10,
      steps: [{ id: 'sa1', text: 'Write intro', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const taskB: Task = {
      id: 'task_b',
      title: 'Quick email',
      category: 'admin',
      status: 'active',
      effort: 'light',
      todaySlot: 'light',
      estimatedMinutes: 5,
      steps: [{ id: 'sb1', text: 'Send reply', done: false }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await putRecord('tasks', taskA);
    await putRecord('tasks', taskB);
    await putRecord('breadcrumbs', {
      id: 'crumb_a',
      taskId: 'task_a',
      taskTitle: 'Long report',
      stepIndex: 0,
      whereStopped: 'Step 1 of 1',
      nextMicroStep: 'Write intro',
      pausedAt: new Date().toISOString(),
      active: true,
    });
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    render(<App />);
    await screen.findAllByText(/Long report/i);

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Resume taskA (10m running)
    fireEvent.click(screen.getByRole('button', { name: /Resume in 1 tap/i }));
    await flushMicrotasks();
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flushMicrotasks();
    expect(screen.getByText('09:00')).toBeInTheDocument();

    // Launch a brand-new 2m starter via QuickCapture while 10m timer is ALREADY running!
    fireEvent.keyDown(window, { key: 'q' });
    const qcBox = await screen.findByLabelText(/Capture thoughts or tasks/i);
    fireEvent.change(qcBox, { target: { value: '- Water desk plant' } });
    fireEvent.click(screen.getByRole('button', { name: /Start 2m now/i }));
    await flushMicrotasks(12);

    // Must NOT snap back to 08:59 of the old timer!
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    await flushMicrotasks();
    expect(screen.getByText('01:50')).toBeInTheDocument();
    expect(screen.queryByText('Write intro')).not.toBeInTheDocument();

    // Park a thought during starter, let starter finish, then click Keep going (5m)
    const scratch = screen.getByLabelText(/Distraction scratchpad/i);
    fireEvent.change(scratch, { target: { value: 'Check mail later' } });
    fireEvent.click(screen.getByRole('button', { name: /^Park$/i }));
    expect(await screen.findByText(/1 parked this session/i)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(111_000);
    });
    await flushMicrotasks();
    expect(screen.getByText(/You crossed the starting line/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Keep going \(5m\)/i }));
    await flushMicrotasks();
    expect(screen.queryByText(/1 parked this session/i)).not.toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    fireEvent.click(screen.getByRole('button', { name: /About right/i }));
    await flushMicrotasks(12);

    let loaded = await db.loadAllData();
    const keepGoingSess = loaded.focusSessions[0];
    expect(keepGoingSess.thoughtsParked).toBe(0);
    expect(new Date(keepGoingSess.endedAt).getTime() - new Date(keepGoingSess.startedAt).getTime()).toBeGreaterThanOrEqual(300_000);

    // Freeform quick outcome must NOT calibrate.
    fireEvent.change(screen.getByLabelText(/Choose task for focus session/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^5m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    fireEvent.click(screen.getByRole('button', { name: /Took longer/i }));
    await flushMicrotasks(12);
    loaded = await db.loadAllData();
    expect(loaded.focusSessions[0].confirmedForCalibration).toBe(false);

    // Switching dropdown away from resumed taskA to taskB clears activeCrumbId so crumb_a stays active.
    fireEvent.click(screen.getAllByRole('button', { name: /^Today$/i })[0]);
    await flushMicrotasks();
    fireEvent.click(await screen.findByRole('button', { name: /Resume in 1 tap/i }));
    await flushMicrotasks();
    fireEvent.click(screen.getByRole('button', { name: /^Adjust$/i }));
    fireEvent.change(screen.getByLabelText(/Choose task for focus session/i), { target: { value: 'task_b' } });
    fireEvent.click(screen.getByRole('button', { name: /^5m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await act(async () => {
      vi.advanceTimersByTime(301_000);
    });
    await flushMicrotasks();
    fireEvent.click(screen.getByRole('button', { name: /About right/i }));
    await flushMicrotasks(12);
    const loadedAfter = await db.loadAllData();
    expect(loadedAfter.breadcrumbs.find((b) => b.id === 'crumb_a')?.active).toBe(true);
  });

  it('supports offline focus soundscapes, 1-min soft warning, 3m stretch break, custom validation, and ?capture=1 shortcut', async () => {
    const db = await import('../lib/db');
    await saveSettings({ ...DEFAULT_SETTINGS, checkInMinutes: 0, hasDismissedDemoHint: true });

    // Simulate PWA Home-Screen Quick Capture shortcut (?capture=1)
    window.history.replaceState(null, '', '/?capture=1');
    render(<App />);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Navigate to Focus and verify custom minutes validation + clamping
    fireEvent.click(screen.getAllByRole('button', { name: /^Focus$/i })[0]);
    const customInput = (await screen.findByLabelText(/Custom minutes/i)) as HTMLInputElement;
    const setBtn = screen.getByRole('button', { name: /^Set$/i });
    fireEvent.change(customInput, { target: { value: '0' } });
    expect(setBtn).toBeDisabled();
    fireEvent.change(customInput, { target: { value: '999' } });
    expect(setBtn).not.toBeDisabled();
    fireEvent.click(setBtn);
    expect(customInput.value).toBe('180');

    // Toggle offline Brown noise and confirm volume slider appears
    const brownBtn = screen.getByRole('button', { name: /Brown noise/i });
    fireEvent.click(brownBtn);
    expect(brownBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText(/Focus audio volume/i)).toBeInTheDocument();

    // Run a 5m session to verify the 1-minute soft transition cue and 3m stretch break
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    fireEvent.click(screen.getByRole('button', { name: /^5m$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Start timer/i }));
    await flushMicrotasks();

    await act(async () => {
      vi.advanceTimersByTime(250_000); // 4m 10s elapsed -> 50s remaining
    });
    await flushMicrotasks();
    expect(screen.getByText(/About 1 minute left/i)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(60_000); // finishes 5m session
    });
    await flushMicrotasks();
    // Ambient sound fades out to Off on completion
    expect(screen.getByRole('button', { name: /Brown noise/i })).toHaveAttribute('aria-pressed', 'false');

    // Launch 1-tap 3m stretch break
    fireEvent.click(screen.getByRole('button', { name: /3m stretch break/i }));
    await flushMicrotasks();
    expect(screen.getByText(/Gentle transition break/i)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(181_000);
    });
    await flushMicrotasks();
    expect(screen.getByText(/Break complete — nice reset/i)).toBeInTheDocument();
    // Break never pollutes focusSessions calibration logs
    const loaded = await db.loadAllData();
    expect(loaded.focusSessions).toHaveLength(0);
  });
});
