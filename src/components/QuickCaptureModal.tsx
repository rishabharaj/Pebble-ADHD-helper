import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { MAX_BRAIN_DUMP_ITEMS, splitBrainDumpDetailed } from '../lib/localAssistant';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Badge, Button } from './ui/Primitives';

interface SpeechRecInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecInstance;
    webkitSpeechRecognition?: new () => SpeechRecInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const QuickCaptureModal: React.FC = () => {
  const {
    quickCaptureOpen,
    setQuickCaptureOpen,
    captureThoughts,
    quickStartFromThought,
    notify,
  } = usePebble();
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const recRef = useRef<SpeechRecInstance | null>(null);
  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const handleClose = useCallback(() => {
    setQuickCaptureOpen(false);
  }, [setQuickCaptureOpen]);

  useDialogFocus(quickCaptureOpen, dialogRef, handleClose, textareaRef);

  useEffect(() => {
    if (!quickCaptureOpen && recRef.current) {
      recRef.current.stop();
      setListening(false);
    }
  }, [quickCaptureOpen]);

  if (!quickCaptureOpen) return null;

  const dumpPreview = splitBrainDumpDetailed(text);
  const previewCount = dumpPreview.items.length;

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    await captureThoughts(text);
    setText('');
    setQuickCaptureOpen(false);
  };

  const handleStartNow = async () => {
    if (!text.trim()) return;
    const cleaned = dumpPreview.items[0] ?? text;
    setText('');
    setQuickCaptureOpen(false);
    await quickStartFromThought(cleaned);
  };

  const toggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event) => {
        const last = event.results[event.results.length - 1];
        const transcript = last?.[0]?.transcript?.trim();
        if (transcript) {
          setText((prev) => (prev.trim() ? `${prev.trim()}\n${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setListening(false);
        notify('Voice input unavailable right now — typing works anytime.');
      };
      rec.onend = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      notify('Could not start voice input.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-[6px]"
      style={{ backgroundColor: 'var(--overlay)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickCaptureOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        className="pebble-modal-enter pebble-modal-glass w-full sm:max-w-lg rounded-t-[24px] sm:rounded-[24px] p-6"
        style={{
          paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="sm:hidden flex justify-center -mt-2 mb-4" aria-hidden="true">
          <div className="w-10 h-1 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        </div>

        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="space-y-1">
            <h2 id="qc-title" className="type-heading">
              Quick capture
            </h2>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Unload it without tags or dates. Paste multiple lines to split automatically.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close quick capture"
            onClick={() => setQuickCaptureOpen(false)}
            className="pebble-icon-btn w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer -mr-2 -mt-2"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                void handleSave();
              }
            }}
            rows={4}
            placeholder={"Buy oat milk\nEmail advisor about registration\nIdea: move desk near window"}
            aria-label="Capture thoughts or tasks"
            className="pebble-input w-full p-4 resize-none"
          />

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              {speechSupported ? (
                <Button
                  variant={listening ? 'warm' : 'ghost'}
                  size="sm"
                  onClick={toggleVoice}
                  aria-label={listening ? 'Stop voice capture' : 'Start voice capture'}
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                  {listening ? 'Listening' : 'Voice'}
                </Button>
              ) : null}
              {dumpPreview.truncated ? (
                <Badge tone="warm">
                  First {MAX_BRAIN_DUMP_ITEMS} of {dumpPreview.totalCount} per batch
                </Badge>
              ) : previewCount > 1 ? (
                <Badge tone="accent">Splits into {previewCount} thoughts</Badge>
              ) : (
                <span className="hidden sm:inline type-meta" style={{ color: 'var(--text-muted)' }}>
                  Ctrl/Cmd + Enter to save
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2">
              {previewCount === 1 ? (
                <Button
                  type="button"
                  variant="warm"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => void handleStartNow()}
                >
                  <Sparkles size={14} />
                  Start 2m now
                </Button>
              ) : null}
              <div className="flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setQuickCaptureOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="md" disabled={!text.trim()}>
                  {previewCount > 1 ? `Save ${previewCount}` : 'Save'}
                </Button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
