import { describe, it, expect } from 'vitest';
import { assertValid, getValidator, validators, SCHEMA_IDS } from '../index.js';
import type { User, Strategy, DailyTask } from '../index.js';

describe('validators', () => {
  describe('assertValid', () => {
    it('should validate a well-formed User', () => {
      const user: User = {
        id: '01912345-6789-7abc-def0-123456789abc',
        email: 'demo@intellinvest.dev',
        password_hash: '$argon2id$v=19$m=65536,t=3,p=4$hash',
        display_name: 'Demo User',
        status: 'active',
        onboarding_status: 'completed',
        created_at: '2026-03-13T00:00:00.000Z',
        updated_at: '2026-03-13T00:00:00.000Z',
      };
      expect(() => assertValid(SCHEMA_IDS.DOMAIN_USER, user)).not.toThrow();
    });

    it('should throw on invalid User (missing required fields)', () => {
      expect(() => assertValid(SCHEMA_IDS.DOMAIN_USER, {})).toThrow(
        /Schema validation failed/,
      );
    });

    it('should throw on invalid User (wrong enum value)', () => {
      const badUser = {
        id: '01912345-6789-7abc-def0-123456789abc',
        email: 'demo@intellinvest.dev',
        password_hash: '$argon2id$hash',
        display_name: 'Demo',
        status: 'unknown_status',
        onboarding_status: 'completed',
        created_at: '2026-03-13T00:00:00.000Z',
        updated_at: '2026-03-13T00:00:00.000Z',
      };
      expect(() => assertValid(SCHEMA_IDS.DOMAIN_USER, badUser)).toThrow();
    });
  });

  describe('assertValid - Strategy', () => {
    it('should validate a well-formed Strategy', () => {
      const strategy: Strategy = {
        id: '01912345-6789-7abc-def0-123456789abc',
        user_id: '01912345-6789-7abc-def0-123456789abd',
        goal_id: '01912345-6789-7abc-def0-123456789abe',
        name: 'Value Investing + DCA',
        current_version: 1,
        status: 'draft',
        created_at: '2026-03-13T00:00:00.000Z',
        updated_at: '2026-03-13T00:00:00.000Z',
      };
      expect(() =>
        assertValid(SCHEMA_IDS.DOMAIN_STRATEGY, strategy),
      ).not.toThrow();
    });

    it('should reject Strategy with invalid status', () => {
      const bad = {
        id: '01912345-6789-7abc-def0-123456789abc',
        user_id: '01912345-6789-7abc-def0-123456789abd',
        goal_id: '01912345-6789-7abc-def0-123456789abe',
        name: 'Test',
        current_version: 1,
        status: 'invalid',
        created_at: '2026-03-13T00:00:00.000Z',
        updated_at: '2026-03-13T00:00:00.000Z',
      };
      expect(() => assertValid(SCHEMA_IDS.DOMAIN_STRATEGY, bad)).toThrow();
    });
  });

  describe('getValidator', () => {
    it('should return a validator function for known schema ID', () => {
      const validate = getValidator(SCHEMA_IDS.DOMAIN_USER);
      expect(typeof validate).toBe('function');
    });

    it('should throw for unknown schema ID', () => {
      expect(() => getValidator('nonexistent.schema')).toThrow(
        /Unknown schema ID/,
      );
    });
  });

  describe('validators map', () => {
    it('should contain all 56 schemas', () => {
      expect(Object.keys(validators).length).toBe(56);
    });

    it('should have matching keys for all SCHEMA_IDS', () => {
      for (const id of Object.values(SCHEMA_IDS)) {
        expect(validators).toHaveProperty(id);
      }
    });
  });
});
