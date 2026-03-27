import { createId } from '../utils/id.js';
import type { DomainEvent } from './types.js';

export function createDomainEvent<T>(params: {
  event_type: string;
  trace_id: string;
  actor_id: string;
  actor_type: 'user' | 'system' | 'ai';
  source_module: string;
  payload: T;
}): DomainEvent<T> {
  return {
    event_id: createId(),
    ...params,
    schema_version: '1.0.0',
    created_at: new Date().toISOString(),
  };
}
