import React from 'react';
import type { Message } from '@finagent/core';
import { TurnCard } from './TurnCard';

interface MessageListProps {
  messages: Message[];
  isLoading: boolean;
  sessionId?: string;
  focused?: boolean;
  lastAnswerAction?: React.ReactNode;
}

export const MessageList = React.memo(function MessageList({ messages, sessionId = '', focused, lastAnswerAction }: MessageListProps) {
  return (
    <div className="trail-message-list min-w-0 px-0.5 py-0">
      {/* Inside the 400px Copilot panel the shell already pads the body; no max-width rail. */}
      <div className="max-w-none space-y-3">
        {messages.map((message, index) => (
          <TurnCard key={`${sessionId}:${message.id}`} message={message} sessionId={sessionId} focused={focused}
            action={index === messages.length - 1 ? lastAnswerAction : undefined} />
        ))}
      </div>
    </div>
  );
});
