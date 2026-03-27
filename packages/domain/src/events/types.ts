export interface DomainEvent<T = unknown> {
  event_id: string;
  event_type: string;
  trace_id: string;
  actor_id: string;
  actor_type: 'user' | 'system' | 'ai';
  source_module: string;
  payload: T;
  schema_version: string;
  created_at: string;
  /** When the real-world event happened (defaults to created_at for backward compat). */
  occurred_at?: string;
  /** When the event bus persisted the event. */
  recorded_at?: string;
  /** When the last handler finished processing. */
  processed_at?: string;
}

export interface IEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(
    eventType: string,
    handler: (event: DomainEvent) => Promise<void>,
  ): void;
  unsubscribe(
    eventType: string,
    handler: (event: DomainEvent) => Promise<void>,
  ): void;
}
