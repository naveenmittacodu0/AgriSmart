import { askAssistant, buildAssistantRequest } from '../../api/assistant.ts';
import type { AnswerLanguage, AssistantRequest, AssistantResponse } from '../../api/assistant.ts';
import { ApiError } from '../../api/client.ts';
import type { ApiFailure } from '../../api/client.ts';

type Exchange = { id: number; question: string; input: AssistantRequest; language: AnswerLanguage };
type Pending = Exchange & { state: 'pending' };
export type Turn = Pending | (Exchange & { state: 'cancelled' })
  | (Exchange & { state: 'answered'; response: AssistantResponse })
  | (Exchange & { state: 'failed'; failure: ApiFailure });

const historyLimit = 16;

export function createConversation(send = askAssistant, now = Date.now) {
  let state: { turns: Turn[]; retryAt: number } = { turns: [], retryAt: 0 };
  let sequence = 0;
  let active: { controller: AbortController; turn: Pending } | null = null;
  const listeners = new Set<() => void>();

  function update(turns: Turn[], retryAt = state.retryAt) {
    state = { turns, retryAt };
    listeners.forEach((listener) => listener());
  }

  function replace(turn: Turn, retryAt = state.retryAt) {
    update(state.turns.map((item) => item.id === turn.id ? turn : item), retryAt);
  }

  function cancelActive() {
    const previous = active;
    active = null;
    previous?.controller.abort();
    return previous?.turn;
  }

  async function request(turn: Pending, append: boolean) {
    const controller = new AbortController();
    active = { controller, turn };
    if (append) update([...state.turns, turn].slice(-historyLimit));
    else replace(turn);

    try {
      const response = await send(turn.input, { signal: controller.signal });
      if (active?.controller !== controller) return;
      active = null;
      replace({ ...turn, state: 'answered', response });
    } catch (error) {
      if (active?.controller !== controller) return;
      active = null;
      const failure = error instanceof ApiError ? error.failure : { kind: 'network' } as const;
      if (failure.kind === 'cancelled') {
        replace({ ...turn, state: 'cancelled' });
        return;
      }
      const retryAt = failure.kind === 'http' && failure.retryAfterMs
        ? Math.max(state.retryAt, Math.min(Number.MAX_SAFE_INTEGER, now() + failure.retryAfterMs)) : state.retryAt;
      replace({ ...turn, state: 'failed', failure }, retryAt);
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    ask(draft: string, language: AnswerLanguage) {
      if (active || state.retryAt > now()) return null;
      const validated = buildAssistantRequest(draft, language);
      if (!validated.input) return null;
      return request({ id: ++sequence, state: 'pending', question: draft.trim(), input: validated.input, language }, true);
    },
    retry() {
      const last = state.turns.at(-1);
      if (active || state.retryAt > now() || !last || (last.state !== 'failed' && last.state !== 'cancelled')) return null;
      return request({ id: last.id, state: 'pending', question: last.question, input: last.input, language: last.language }, false);
    },
    cancel() {
      const turn = cancelActive();
      if (turn) replace({ ...turn, state: 'cancelled' });
    },
    clear() {
      cancelActive();
      update([]);
    },
  };
}
