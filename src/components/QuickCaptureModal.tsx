import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, X } from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { MAX_BRAIN_DUMP_ITEMS, splitBrainDumpDetailed } from '../lib/localAssistant';
import { useDialogFocus } from '../lib/useDialogFocus';
import { Button } from './ui/Primitives';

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
  const { quickCaptureOpen, setQuickCaptureOpen, captureThoughts, notify } = usePebble();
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(15, 20, 18, 0.48)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) setQuickCaptureOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl"
        style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 id="qc-title" className="text-lg font-semibold">
              Quick capture
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Just unload it — no tags or dates needed. Paste multiple lines to split automatically.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Close quick capture"
            onClick={() => setQuickCaptureOpen(false)}
          >
            <X size={18} />
          </Button>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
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
            placeholder={"Buy oat milk\nEmail advisor about registration\nIdea: move desk near window..."}
            aria-label="Capture thoughts or tasks"
            className="w-full rounded-xl p-3 text-sm resize-none"
            style={{
              backgroundColor: 'var(--bg)',
              color: 'var(--text)',
              border: '1px solid var(--border-strong)',
            }}
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {speechSupported ? (
                <Button
                  variant={listening ? 'warm' : 'ghost'}
                  size="sm"
                  onClick={toggleVoice}
                  aria-label={listening ? 'Stop voice capture' : 'Start voice capture'}
                >
                  {listening ? <MicOff size={16} /> : <Mic size={16} />}
                  {listening ? 'Listening...' : 'Voice'}
                </Button>
              ) : null}
              <span className="text-xs" style={{ color: dumpPreview.truncated ? 'var(--warm)' : 'var(--text-muted)' }}>
                {dumpPreview.truncated
                  ? `First ${MAX_BRAIN_DUMP_ITEMS} of ${dumpPreview.totalCount} lines will be saved per batch`
                  : previewCount > 1
                    ? `Will split into ${previewCount} thoughts`
                    : 'Ctrl/Cmd + Enter to save'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setQuickCaptureOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" disabled={!text.trim()}>
                {previewCount > 1 ? `Save ${previewCount}` : 'Save'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
