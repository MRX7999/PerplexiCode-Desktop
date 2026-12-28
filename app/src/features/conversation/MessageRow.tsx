import type { UiMessage } from '@pcd/protocol';
import { memo, type ReactNode } from 'react';
import { useMessage } from '@/stores/sessions';
import { isPendingAsk } from './actions';
import { ApprovalBar } from './ApprovalBar';
import { CompletionCard, FollowupCard, SubtaskCard } from './Cards';
import { CommandCard } from './CommandCard';
import { useScope } from './context';
import { ApiReq, AssistantText, CheckpointRow, ErrorRow, InfoRow, Reasoning, UserBubble } from './Rows';
import { ToolCard } from './ToolCard';

function Body({ message }: { message: UiMessage }): ReactNode {
  const pending = isPendingAsk(message);
  switch (message.type) {
    case 'user':
      return <UserBubble message={message} />;
    case 'text':
      return <AssistantText message={message} />;
    case 'reasoning':
      return <Reasoning message={message} />;
    case 'api_req':
      return <ApiReq message={message} />;
    case 'tool':
      return <ToolCard message={message}>{pending ? <ApprovalBar message={message} /> : null}</ToolCard>;
    case 'command':
      return <CommandCard message={message}>{pending ? <ApprovalBar message={message} /> : null}</CommandCard>;
    case 'completion':
      return (
        <>
          <CompletionCard message={message} />
          {pending && <AskFooter message={message} />}
        </>
      );
    case 'followup':
      return <FollowupCard message={message} />;
    case 'subtask':
      return <SubtaskCard message={message} />;
    case 'checkpoint':
      return <CheckpointRow message={message} />;
    case 'error':
      return (
        <>
          <ErrorRow message={message} />
          {pending && <AskFooter message={message} />}
        </>
      );
    case 'info':
      return (
        <>
          <InfoRow message={message} />
          {pending && <AskFooter message={message} />}
        </>
      );
  }
}

function AskFooter({ message }: { message: UiMessage }) {
  return (
    <div className="mt-2">
      <ApprovalBar message={message} />
    </div>
  );
}

/** One row of a message list; subscribes only to its own message so streaming re-renders one row. */
export const MessageRow = memo(function MessageRow({ id }: { id: string }) {
  const { sessionId, taskId } = useScope();
  const message = useMessage(sessionId, id, taskId);
  if (!message) return null;
  return (
    <div data-testid={`msg-${message.type}`} data-message-id={message.id} data-partial={message.partial ? 'true' : undefined} className="pc-msg">
      <Body message={message} />
    </div>
  );
});
