/**
 * ResolverRegistry — Routes card_type to the appropriate ICardResolver.
 *
 * FEAT-15 · CP-03
 */

import type { ResolverType } from '@intellinvest/config';
import type { ICardResolver } from './base-resolver.js';

// ─── Registry Interface ─────────────────────────────────────────────────────

export interface IResolverRegistry {
  register(resolver: ICardResolver): void;
  getResolver(type: ResolverType): ICardResolver | undefined;
  getResolverForCardType(card_type: string): ICardResolver | undefined;
}

// ─── Default Implementation ─────────────────────────────────────────────────

export class ResolverRegistry implements IResolverRegistry {
  private readonly byType = new Map<ResolverType, ICardResolver>();

  register(resolver: ICardResolver): void {
    this.byType.set(resolver.type, resolver);
  }

  getResolver(type: ResolverType): ICardResolver | undefined {
    return this.byType.get(type);
  }

  getResolverForCardType(card_type: string): ICardResolver | undefined {
    for (const resolver of this.byType.values()) {
      if (resolver.canResolve(card_type)) return resolver;
    }
    return undefined;
  }
}

// ─── Re-exports ─────────────────────────────────────────────────────────────

export type {
  ICardResolver,
  ResolverContext,
  ResolverResult,
  ResolverPartialUpdate,
  EntityAnnotation,
  EnrichedContext,
} from './base-resolver.js';
