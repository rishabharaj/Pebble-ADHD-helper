import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Check,
  Inbox,
  Play,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { assistOrganizeThoughts } from '../lib/aiClient';
import { daysBetween, toLocalDateKey } from '../lib/dates';
import { estimateTaskMinutesLocal, MAX_BRAIN_DUMP_ITEMS, splitBrainDumpDetailed } from '../lib/localAssistant';
import {
  THOUGHT_CATEGORY_LABELS,
  type OrganizedThoughtSuggestion,
  type Thought,
  type ThoughtCategory,
} from '../types';
import { Badge, Button, Card, EmptyState, PageCanopy, SheetBody } from '../components/ui/Primitives';

const SORT_BUCKETS: Array<Exclude<ThoughtCategory, 'unsorted'>> = [
  'quick_win',
  'action',
  'idea',
  'waiting',
  'maybe',
];

function categoryMedallion(cat: ThoughtCategory): string {
  switch (cat) {
    case 'quick_win':
      return 'pebble-medallion-sage';
    case 'action':
      return 'pebble-medallion-sand';
    case 'idea':
      return 'pebble-medallion-mist';
    case 'waiting':
      return 'pebble-medallion-slate';
    default:
      return 'pebble-medallion-slate';
  }
}

export const CaptureView: React.FC = () => {
  const {
    thoughts,
    settings,
    captureThoughts,
    updateThought,
    applyThoughtCategories,
    archiveStaleThoughts,
    deleteThought,
    promoteThoughtToTask,
    quickStartFromThought,
    notify,
  } = usePebble();

  const [dump, setDump] = useState('');
  const [filter, setFilter] = useState<'inbox' | 'all' | 'archived'>('inbox');
  const [categoryFilter, setCategoryFilter] = useState<'all' | Exclude<ThoughtCategory, 'unsorted'>>('all');
  const [showRawWhilePreview, setShowRawWhilePreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<OrganizedThoughtSuggestion[] | null>(null);
  const [meta, setMeta] = useState<{ label: string; notice?: string } | null>(null);

  const inboxThoughts = useMemo(() => thoughts.filter((t) => t.status === 'inbox'), [thoughts]);
  const sortedCategoriesPresent = useMemo(() => {
    const present = new Set<Exclude<ThoughtCategory, 'unsorted'>>();
    for (const t of inboxThoughts) {
      if (t.category !== 'unsorted') present.add(t.category);
    }
    return SORT_BUCKETS.filter((b) => present.has(b));
  }, [inboxThoughts]);
  const staleInboxCount = useMemo(() => {
    const todayKey = toLocalDateKey();
    return inboxThoughts.filter(
      (t) => daysBetween(toLocalDateKey(new Date(t.createdAt)), todayKey) >= 14,
    ).length;
  }, [inboxThoughts]);
  const activeCategoryFilter =
    categoryFilter !== 'all' && sortedCategoriesPresent.includes(categoryFilter)
      ? categoryFilter
      : 'all';
  useEffect(() => {
    if (categoryFilter !== 'all' && !sortedCategoriesPresent.includes(categoryFilter)) {
      setCategoryFilter('all');
    }
  }, [categoryFilter, sortedCategoriesPresent]);
  const visibleThoughts = useMemo(() => {
    if (filter === 'inbox') {
      if (activeCategoryFilter === 'all') return inboxThoughts;
      return inboxThoughts.filter((t) => t.category === activeCategoryFilter);
    }
    if (filter === 'archived') return thoughts.filter((t) => t.status === 'archived');
    return thoughts;
  }, [activeCategoryFilter, filter, inboxThoughts, thoughts]);

  const dumpPreview = splitBrainDumpDetailed(dump);
  const previewSplitCount = dumpPreview.items.length;

  const handleDumpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dump.trim()) return;
    await captureThoughts(dump);
    setDump('');
  };

  const handleOrganize = async () => {
    if (inboxThoughts.length === 0) return;
    setBusy(true);
    try {
      const res = await assistOrganizeThoughts(inboxThoughts, settings);
      setSuggestions(res.data);
      setShowRawWhilePreview(false);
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
    setCategoryFilter('all');
  };

  const promoteSuggestion = async (item: OrganizedThoughtSuggestion, toToday: boolean) => {
    const original = thoughts.find((t) => t.id === item.thoughtId);
    if (!original) return;
    await promoteThoughtToTask(original, {
      title: item.cleanTitle,
      todaySlot: toToday ? 'light' : 'none',
      estimatedMinutes: item.estimatedMinutes ?? (item.suggestedCategory === 'quick_win' ? 5 : 20),
    });
    setSuggestions((prev) => {
      if (!prev) return null;
      const next = prev.filter((s) => s.thoughtId !== item.thoughtId);
      return next.length > 0 ? next : null;
    });
  };

  const groupedSuggestions = useMemo(() => {
    if (!suggestions || suggestions.length === 0) return null;
    const groups = SORT_BUCKETS.map((bucket) => ({
      bucket,
      items: suggestions.filter((s) => s.suggestedCategory === bucket),
    })).filter((g) => g.items.length > 0);
    return groups.length > 0 ? groups : null;
  }, [suggestions]);

  const handlePromoteSingle = async (thought: Thought) => {
    const estimatedMinutes = estimateTaskMinutesLocal(thought.text).minutes;
    await promoteThoughtToTask(thought, { todaySlot: 'none', estimatedMinutes });
  };

  const handleStartThoughtNow = async (thought: Thought) => {
    const task = await quickStartFromThought(thought.text);
    if (!task) return;
    await updateThought(thought.id, {
      status: 'promoted',
      category: thought.category === 'unsorted' ? 'action' : thought.category,
      linkedTaskId: task.id,
    });
  };

  return (
    <div className="space-y-6">
      <PageCanopy
        title="Capture & Sort"
        subtitle="Unload racing thoughts first. Sorting is optional and always previewed before applying."
        action={
          <div className="pebble-segment-dark">
            {(['inbox', 'all', 'archived'] as const).map((tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  data-active={active}
                  onClick={() => {
                    setFilter(tab);
                    setCategoryFilter('all');
                  }}
                  className="pebble-segment-dark-item type-meta px-3 capitalize cursor-pointer"
                >
                  {tab === 'inbox' ? `Inbox (${inboxThoughts.length})` : tab}
                </button>
              );
            })}
          </div>
        }
      >
        <div className="pebble-glass p-4 sm:p-6">
          <form onSubmit={handleDumpSubmit} className="space-y-4">
            <label htmlFor="brain-dump-box" className="type-body font-semibold block">
              Brain dump (one thought per line, or paste a whole list)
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
              rows={3}
              placeholder={"Buy milk\nEmail professor about slide deck\nIdea: quiet desk timer"}
              className="pebble-input w-full p-4 resize-y"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t pebble-divider">
              {dumpPreview.truncated ? (
                <Badge tone="warm">
                  Saving first {MAX_BRAIN_DUMP_ITEMS} of {dumpPreview.totalCount} lines per batch
                </Badge>
              ) : previewSplitCount > 1 ? (
                <Badge tone="accent">{previewSplitCount} separate thoughts detected</Badge>
              ) : (
                <span className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  No tags, dates, or priorities required
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {staleInboxCount > 0 ? (
                  <Button
                    variant="glass"
                    size="sm"
                    onClick={() => {
                      void archiveStaleThoughts(14).then((count) => {
                        if (count > 0) setSuggestions(null);
                      });
                    }}
                  >
                    <Archive size={14} />
                    Tuck older away ({staleInboxCount})
                  </Button>
                ) : null}
                <Button
                  variant="glass"
                  size="sm"
                  disabled={inboxThoughts.length === 0 || busy}
                  onClick={() => void handleOrganize()}
                >
                  <Sparkles size={14} />
                  {busy ? 'Sorting...' : 'Help sort these'}
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={!dump.trim()}>
                  {previewSplitCount > 1 ? `Capture ${previewSplitCount} thoughts` : 'Capture thought'}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </PageCanopy>

      <SheetBody>

      {/* Preview-First Thought Organizer */}
      {groupedSuggestions ? (
        <Card tone="anchor" className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="type-heading">Suggested groupings (preview)</h2>
                <Badge tone="accent">{meta?.label ?? 'Local Smart Engine'}</Badge>
              </div>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                Nothing has been changed yet. Adjust categories, promote a task, or apply labels only.
              </p>
              {meta?.notice ? (
                <p className="type-meta" style={{ color: 'var(--warm)' }}>
                  {meta.notice}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Close sorting preview"
              onClick={() => setSuggestions(null)}
              className="pebble-icon-btn w-9 h-9 flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>

          <div className="space-y-4">
            {groupedSuggestions.map(({ bucket, items }) => (
              <div key={bucket} className="space-y-2">
                <h3 className="type-meta font-semibold px-1" style={{ color: 'var(--text-muted)' }}>
                  {THOUGHT_CATEGORY_LABELS[bucket]} ({items.length})
                </h3>
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.thoughtId}
                      className="rounded-[12px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="type-body font-medium break-words">{item.cleanTitle}</p>
                        <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Category for ${item.cleanTitle}`}
                          value={item.suggestedCategory}
                          onChange={(e) =>
                            changeSuggestionCategory(
                              item.thoughtId,
                              e.target.value as Exclude<ThoughtCategory, 'unsorted'>,
                            )
                          }
                          className="pebble-input px-3 py-1.5"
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

          <div className="flex flex-wrap gap-2 pt-4 border-t pebble-divider">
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

      {/* Category Filter Chips */}
      {filter === 'inbox' && sortedCategoriesPresent.length > 0 && !groupedSuggestions ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter inbox by category">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className="type-meta rounded-full px-3 min-h-[36px] font-medium cursor-pointer"
            style={{
              backgroundColor: activeCategoryFilter === 'all' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
              color: activeCategoryFilter === 'all' ? 'var(--accent)' : 'var(--text-muted)',
              border: `1px solid ${activeCategoryFilter === 'all' ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
            }}
          >
            All ({inboxThoughts.length})
          </button>
          {sortedCategoriesPresent.map((bucket) => {
            const count = inboxThoughts.filter((t) => t.category === bucket).length;
            const active = activeCategoryFilter === bucket;
            return (
              <button
                key={bucket}
                type="button"
                onClick={() => setCategoryFilter(bucket)}
                className="type-meta rounded-full px-3 min-h-[36px] font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                  border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                }}
              >
                {THOUGHT_CATEGORY_LABELS[bucket]} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Stored Thoughts Rows */}
      {groupedSuggestions && !showRawWhilePreview ? (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setShowRawWhilePreview(true)}
            className="type-meta underline underline-offset-4 cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            Show raw inbox underneath ({visibleThoughts.length})
          </button>
        </div>
      ) : visibleThoughts.length === 0 ? (
        <EmptyState
          icon={<Inbox size={20} />}
          title={filter === 'inbox' ? 'Inbox is quiet' : 'Nothing here yet'}
          description="Whenever something pops into your head, press Q or use the box above so your working memory can let it go."
        />
      ) : (
        <div className="space-y-2">
          {visibleThoughts.map((thought) => (
            <Card key={thought.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`pebble-medallion ${categoryMedallion(thought.category)}`} aria-hidden="true">
                  <Inbox size={18} strokeWidth={1.85} />
                </span>
                <div className="space-y-1 min-w-0">
                  <p className="type-body break-words">{thought.text}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={thought.category === 'unsorted' ? 'neutral' : 'accent'}>
                      {THOUGHT_CATEGORY_LABELS[thought.category]}
                    </Badge>
                    {thought.status === 'promoted' ? <Badge tone="neutral">In Tasks</Badge> : null}
                    {thought.status === 'archived' ? <Badge tone="neutral">Parked</Badge> : null}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {thought.status === 'inbox' ? (
                  <>
                    <Button
                      variant="warm"
                      size="sm"
                      onClick={() => void handleStartThoughtNow(thought)}
                    >
                      <Play size={14} />
                      Start 2m
                    </Button>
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
                      <Archive size={16} />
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
                  <Trash2 size={16} />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      </SheetBody>
    </div>
  );
};
