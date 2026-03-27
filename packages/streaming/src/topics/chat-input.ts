/**
 * chat.input Topic — User messages entering the streaming pipeline.
 */

export const TOPIC_CHAT_INPUT = 'chat.input';

export interface ChatInputMessage {
  userId: string;
  message: string;
  conversationId: string | null;
  sessionState: Record<string, unknown> | null;
  traceId: string;
  timestamp: number;
  language: 'en' | 'zh';
}

export function serializeChatInput(msg: ChatInputMessage): string {
  return JSON.stringify(msg);
}

export function deserializeChatInput(raw: string): ChatInputMessage {
  return JSON.parse(raw) as ChatInputMessage;
}
