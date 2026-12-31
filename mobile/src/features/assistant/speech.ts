import type { AnswerLanguage } from '../../api/assistant.ts';

const locales: Record<AnswerLanguage, string> = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN' };
type Voice = { identifier: string; language: string };
type SpeechEngine = {
  maxSpeechInputLength: number;
  getAvailableVoicesAsync: () => Promise<Voice[]>;
  stop: () => Promise<void>;
  speak: (text: string, options: {
    language: string; voice: string; onDone: () => void; onStopped: () => void; onError: () => void;
  }) => void;
};

export function chooseVoice(voices: Voice[], language: AnswerLanguage) {
  const tag = (value: string) => value.replace(/_/g, '-').toLowerCase();
  return voices.find((voice) => tag(voice.language) === tag(locales[language]))
    ?? voices.find((voice) => tag(voice.language).split('-')[0] === language);
}

export function splitSpeech(text: string, engineLimit: number) {
  const limit = Math.min(1200, Math.floor(engineLimit));
  if (!Number.isFinite(limit) || limit < 2) return [];
  let remaining = text.trim();
  const parts: string[] = [];
  while (remaining.length > limit) {
    const end = remaining.slice(0, limit);
    const sentence = end.match(/^.*[.!?।](?=\s|$)/su)?.[0].length ?? 0;
    const space = end.search(/\s\S*$/u);
    let cut = sentence >= limit / 3 ? sentence : space > 0 ? space : limit;
    if (/[\uD800-\uDBFF]/.test(end[cut - 1])) cut--;
    parts.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) parts.push(remaining);
  return parts;
}

export function createSpeech(engine: SpeechEngine) {
  let state: {
    id: number | null; status: 'idle' | 'playing' | 'noVoice' | 'error'; lastPlayedId: number | null;
  } = { id: null, status: 'idle', lastPlayedId: null };
  let version = 0;
  let speakingVersion: number | null = null;
  let stopping: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  function update(next: Partial<typeof state>) {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  }

  function cutOff() {
    stopping = stopping.catch(() => {}).then(async () => {
      if (speakingVersion === null) return;
      await engine.stop();
      speakingVersion = null;
    });
    return stopping;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    stop() {
      ++version;
      update({ id: null, status: 'idle' });
      return cutOff();
    },
    async start(id: number, text: string, language: AnswerLanguage) {
      const current = ++version;
      update({ id, status: 'playing' });
      const fail = () => {
        if (speakingVersion === current) speakingVersion = null;
        if (version === current) update({ id, status: 'error' });
      };
      try {
        await cutOff();
        if (version !== current) return;
        const voice = chooseVoice(await engine.getAvailableVoicesAsync(), language);
        if (version !== current) return;
        if (!voice) {
          update({ id, status: 'noVoice' });
          return;
        }
        const { identifier, language: voiceLanguage } = voice;
        const parts = splitSpeech(text, engine.maxSpeechInputLength);
        if (!parts.length) {
          fail();
          return;
        }
        function speak(index: number) {
          if (version !== current || state.status !== 'playing') return;
          if (index === parts.length) {
            update({ id: null, status: 'idle' });
            return;
          }
          try {
            speakingVersion = current;
            update({ lastPlayedId: id });
            engine.speak(parts[index], {
              language: voiceLanguage.replace(/_/g, '-'), voice: identifier,
              onDone: () => {
                if (speakingVersion === current) speakingVersion = null;
                speak(index + 1);
              },
              onError: fail,
              onStopped: () => {
                if (speakingVersion === current) speakingVersion = null;
                if (version === current) update({ id: null, status: 'idle' });
              },
            });
          } catch {
            fail();
          }
        }
        speak(0);
      } catch {
        fail();
      }
    },
  };
}
