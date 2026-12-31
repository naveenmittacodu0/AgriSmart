type Capability = 'answers' | 'transcription';
type Technology = { model: string; provider: 'Groq' };

let snapshot: Partial<Record<Capability, Technology>> = {};
const listeners = new Set<() => void>();

export const assistantTechnologies = {
  getSnapshot: () => snapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  report(capability: Capability, { model, provider }: Technology) {
    const previous = snapshot[capability];
    if (previous?.model === model && previous.provider === provider) return;
    snapshot = { ...snapshot, [capability]: { model, provider } };
    listeners.forEach((listener) => listener());
  },
};
