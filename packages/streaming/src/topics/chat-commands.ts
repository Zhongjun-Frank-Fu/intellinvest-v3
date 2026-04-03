/**
 * chat.commands Topic — System commands for session control.
 *
 * P02-S6-T01: Abort, reconnect, resume commands from client or system.
 */

export const TOPIC_CHAT_COMMANDS = 'chat.commands';

export type CommandType = 'abort' | 'reconnect' | 'resume' | 'reset';

export interface CommandEventMessage {
  /** Command type */
  command: CommandType;
  /** Target session or conversation */
  target_conversation_id: string;
  /** Reason for the command */
  reason?: string;
  /** Additional command-specific data */
  data?: Record<string, unknown>;
}
