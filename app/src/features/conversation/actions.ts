import type { AskKind, RespondParams, UiMessage } from '@pcd/protocol';
import { useSessions, type MessageList, type SessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { strings } from './strings';

export type RememberScope = NonNullable<RespondParams['remember']>;

/** Ask kinds that approve an action (and can be remembered / batch-approved). */
export const APPROVAL_KINDS: ReadonlySet<AskKind> = new Set<AskKind>(['tool', 'command', 'mode_switch', 'new_task']);

export function isPendingAsk(message: UiMessage | undefined): message is UiMessage & { ask: NonNullable<UiMessage['ask']> } {
  return Boolean(message?.ask && !message.ask.resolved);
}

export interface RespondOptions {
  text?: string;
  remember?: RememberScope;
  /** Move focus back to the composer afterwards (default true). */
  refocus?: boolean;
}

/** Answers an ask. Errors are shown as a toast; resolves false when the call failed. */
export async function respondToAsk(sessionId: string, message: UiMessage, response: RespondParams['response'], options: RespondOptions = {}): Promise<boolean> {
  const t = strings.t;
  const kind = message.ask?.kind;
  const params: RespondParams = { sessionId, askId: message.id, response };
  if (options.text?.trim()) params.text = options.text.trim();
  if (options.remember && kind && (kind === 'tool' || kind === 'command')) params.remember = options.remember;
  try {
    await useSessions.getState().respond(params);
    if (options.refocus !== false) useUi.getState().focusComposer();
    return true;
  } catch (error) {
    toast.error(error, t('respondFailed'));
    return false;
  }
}

function pendingIn(list: MessageList | undefined, out: UiMessage[]): void {
  if (!list) return;
  for (const id of list.ids) {
    const message = list.byId[id];
    if (isPendingAsk(message) && APPROVAL_KINDS.has(message.ask.kind)) out.push(message);
  }
}

/** Unresolved approval asks of the root task and every subtask, in display order. */
export function pendingApprovals(view: SessionView | undefined): UiMessage[] {
  const out: UiMessage[] = [];
  if (!view) return out;
  pendingIn(view.messages, out);
  for (const list of Object.values(view.subtaskMessages)) pendingIn(list, out);
  return out;
}

export async function approveAll(sessionId: string, messages: UiMessage[]): Promise<void> {
  for (const message of messages) {
    if (!(await respondToAsk(sessionId, message, 'yes', { refocus: false }))) return;
  }
  useUi.getState().focusComposer();
}

/** Continue an aborted / failed task ("Resume" in the extension). */
export async function resumeTask(sessionId: string): Promise<void> {
  try {
    await useSessions.getState().send({ sessionId, text: strings.t('resumeText') });
  } catch (error) {
    toast.error(error, strings.t('sendFailed'));
  }
}

export async function sendText(sessionId: string, text: string): Promise<void> {
  try {
    await useSessions.getState().send({ sessionId, text });
  } catch (error) {
    toast.error(error, strings.t('sendFailed'));
  }
}
