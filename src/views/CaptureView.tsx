import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Check,
  Inbox,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { assistOrganizeThoughts } from '../lib/aiClient';
import { MAX_BRAIN_DUMP_ITEMS, splitBrainDumpDetailed } from '../lib/localAssistant';
import {
  THOUGHT_CATEGORY_LABELS,
  type OrganizedThoughtSuggestion,
  type Thought,
  type ThoughtCategory,
} from '../types';
import { Badge, Button, Card, EmptyState } from '../components/ui/Primitives';

const SORT_BUCKETS: Array<Exclude<ThoughtCategory, 'unsorted'>> = [
  'quick_win',
  'action',
  'idea',
  'waiting',
  'maybe',
];

export const CaptureView: React.FC = () => {
  const {
    thoughts,
    settings,
    captureThoughts,
    updateThought,
    applyThoughtCategories,
    deleteThought,
    promoteThoughtToTask,
    notify,
  } = usePebble();

  const [dump, setDump] = useState('');
  const [filter, setFilter] = useState<'inbox' | 'all' | 'archived'>('inbox');
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<OrganizedThoughtSuggestion[] | null>(null);
  const [meta, setMeta] = useState<{ label: string; notice?: string } | null>(null);

  const inboxThoughts = useMemo(() => thoughts.filter((t) => t.status === 'inbox'), [thoughts]);
  const visibleThoughts = useMemo(() => {
    if (filter === 'inbox') return inboxThoughts;
    if (filter === 'archived') return thoughts.filter((t) => t.status === 'archived');
    return thoughts;
  }, [filter, inboxThoughts, thoughts]);

  const dumpPreview = splitBrainDumpDetailed(dump);
  const previewSplitCount = dumpPreview.items.length;

  const handleDumpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dump.trim()) return;
    await captureThoughts(dump);
    setDump('');
  };

  const handleOrganize = async () => {
    const targets = inboxThoughts;
    if (targets.length === 0) return;
    setBusy(true);
    try {
      const res = await assistOrganizeThoughts(targets, settings);
      setSuggestions(res.data);
      setMeta({ label: res.modelLabel, notice: res.notice });
    } finally {
      setBusy(false);
    }
  };

  const changeSuggestionCategory = (thoughtId: string, cat: Exclude<ThoughtCategory, 'unsorted'>) => {
    setSuggestions((prev) =>
      prev
        ? prev.map((s) => (s.thoughtId === thoughtId ? { ...s, suggestedCategory: cat } : s))
        : prev,
    );
  };

  const applyAllSuggestions = async () => {
    if (!suggestions) return;
    await applyThoughtCategories(
      suggestions.map((item) => ({ id: item.thoughtId, category: item.suggestedCategory })),
    );
    notify('Thoughts grouped calmly. Promote only what matters.');
    setSuggestions(null);
  };

  const promoteSuggestion = async (item: OrganizedThoughtSuggestion, toToday: boolean) => {
    const original = thoughts.find((t) => t.id === item.thoughtId);
    if (!original) return;
    await promoteThoughtToTask(original, {
      title: item.cleanTitle,
      todaySlot: toToday ? 'light' : 'none',
      estimatedMinutes: item.estimatedMinutes ?? (item.suggestedCategory === 'quick_win' ? 5 : 20),
    });
    setSuggestions((prev) => prev?.filter((s) => s.thoughtId !== item.thoughtId) ?? null);
  };

  const groupedSuggestions = useMemo(() => {
    if (!suggestions) return null;
    return SORT_BUCKETS.map((bucket) => ({
      bucket,
      items: suggestions.filter((s) => s.suggestedCategory === bucket),
    })).filter((g) => g.items.length > 0);
  }, [suggestions]);

  const handlePromoteSingle = async (thought: Thought) => {
    await promoteThoughtToTask(thought, { todaySlot: 'none', estimatedMinutes: 15 });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Capture &amp; Sort</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          Unload racing thoughts first. Sorting is optional and always previewed before applying.
        </p>
      </div>

      {/* Zero-tax Brain Dump Box */}
      <Card>
        <form onSubmit={handleDumpSubmit} className="space-y-3">
          <label htmlFor="brain-dump-box" className="text-sm font-medium block">
            Brain dump (one thought per line, or paste a whole messy list)
          </label>
          <textarea
            id="brain-dump-box"
            value={dump}
            onChange={(e) => setDump(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleDumpSubmit(e);
              }
            }}
            rows={4}
            placeholder={"Buy milk\nEmail professor about slide deck\nFix navbar glitch\nIdea: quiet desk timer...\n(Paste 15 lines at once and they split automatically)"}
            className="w-full rounded-xl p-3 text-sm resize-y"
            style={{
              backgroundColor: 'var(--bg)',
              color: 'var(--text)',
              border: '1px solid var(--border-strong)',
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs" style={{ color: dumpPreview.truncated ? 'var(--warm)' : 'var(--text-muted)' }}>
              {dumpPreview.truncated
                ? `Saving first ${MAX_BRAIN_DUMP_ITEMS} of ${dumpPreview.totalCount} lines — paste the rest in a second batch.`
                : previewSplitCount > 1
                  ? `${previewSplitCount} separate thoughts detected`
                  : 'No tags, dates, or priorities required'}
            </span>
            <Button type="submit" variant="primary" disabled={!dump.trim()}>
              {previewSplitCount > 1 ? `Capture ${previewSplitCount} thoughts` : 'Capture thought'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Organize Trigger Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl p-1"
          style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
        >
          {(['inbox', 'all', 'archived'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer"
              style={{
                backgroundColor: filter === tab ? 'var(--surface)' : 'transparent',
                color: filter === tab ? 'var(--text)' : 'var(--text-muted)',
              }}
            >
              {tab === 'inbox' ? `Inbox (${inboxThoughts.length})` : tab}
            </button>
          ))}
        </div>

        <Button
          variant="warm"
          size="sm"
          disabled={inboxThoughts.length === 0 || busy}
          onClick={() => void handleOrganize()}
        >
          <Sparkles size={14} />
          {busy ? 'Sorting...' : 'Help sort these'}
        </Button>
      </div>

      {/* Preview-First Thought Organizer */}
      {groupedSuggestions ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">Suggested groupings (preview)</h2>
                <Badge tone="accent">{meta?.label ?? 'Local Smart Engine'}</Badge>
              </div>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                Nothing has been changed yet. Adjust categories, promote a task, or apply labels only.
              </p>
              {meta?.notice ? (
                <p className="text-xs mt-1" style={{ color: 'var(--warm)' }}>
                  {meta.notice}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Close sorting preview"
              onClick={() => setSuggestions(null)}
              className="p-1 cursor-pointer rounded"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-4">
            {groupedSuggestions.map(({ bucket, items }) => (
              <div key={bucket} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  {THOUGHT_CATEGORY_LABELS[bucket]} ({items.length})
                </h3>
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.thoughtId}
                      className="rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium break-words">{item.cleanTitle}</p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Category for ${item.cleanTitle}`}
                          value={item.suggestedCategory}
                          onChange={(e) =>
                            changeSuggestionCategory(
                              item.thoughtId,
                              e.target.value as Exclude<ThoughtCategory, 'unsorted'>,
                            )
                          }
                          className="rounded-lg px-2 py-1 text-xs"
                          style={{
                            backgroundColor: 'var(--surface)',
                            color: 'var(--text)',
                            border: '1px solid var(--border-strong)',
                          }}
                        >
                          {SORT_BUCKETS.map((b) => (
                            <option key={b} value={b}>
                              {THOUGHT_CATEGORY_LABELS[b]}
                            </option>
                          ))}
                        </select>
                        {(item.suggestedCategory === 'action' || item.suggestedCategory === 'quick_win') ? (
                          <>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void promoteSuggestion(item, false)}
                            >
                              Make task
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => void promoteSuggestion(item, true)}
                            >
                              Today
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t">
            <Button variant="primary" size="sm" onClick={() => void applyAllSuggestions()}>
              <Check size={14} />
              Save these labels
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSuggestions(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Stored Thoughts List */}
      {visibleThoughts.length === 0 ? (
        <EmptyState
          icon={<Inbox size={20} />}
          title={filter === 'inbox' ? 'Inbox is quiet' : 'Nothing here yet'}
          description="Whenever something pops into your head, press Q or use the box above so your working memory can let it go."
        />
      ) : (
        <div className="space-y-2">
          {visibleThoughts.map((thought) => (
            <div
              key={thought.id}
              className="pebble-surface rounded-2xl p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-sm break-words">{thought.text}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={thought.category === 'unsorted' ? 'neutral' : 'accent'}>
                    {THOUGHT_CATEGORY_LABELS[thought.category]}
                  </Badge>
                  {thought.status === 'promoted' ? <Badge tone="neutral">In Tasks</Badge> : null}
                  {thought.status === 'archived' ? <Badge tone="neutral">Parked</Badge> : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {thought.status === 'inbox' ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void handlePromoteSingle(thought)}>
                      <ArrowUpRight size={14} />
                      Make task
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Park "${thought.text}"`}
                      onClick={() => void updateThought(thought.id, { status: 'archived' })}
                    >
                      <Archive size={15} />
                    </Button>
                  </>
                ) : null}
                {thought.status === 'archived' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void updateThought(thought.id, { status: 'inbox' })}
                  >
                    Restore
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete "${thought.text}"`}
                  onClick={() => void deleteThought(thought.id)}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
