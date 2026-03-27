import { describe, it, expect } from 'vitest';
import {
  camelToSnake,
  snakeToCamel,
  toSnake,
  toCamel,
  toSnakeArray,
} from '../mappers/case-transform.js';

describe('camelToSnake', () => {
  it('converts simple camelCase', () => {
    expect(camelToSnake('userId')).toBe('user_id');
    expect(camelToSnake('createdAt')).toBe('created_at');
    expect(camelToSnake('portfolioId')).toBe('portfolio_id');
  });

  it('handles already snake_case', () => {
    expect(camelToSnake('user_id')).toBe('user_id');
  });

  it('handles single word', () => {
    expect(camelToSnake('id')).toBe('id');
    expect(camelToSnake('email')).toBe('email');
  });

  it('handles multiple uppercase letters', () => {
    expect(camelToSnake('aiRunId')).toBe('ai_run_id');
    expect(camelToSnake('riskLevel')).toBe('risk_level');
  });
});

describe('snakeToCamel', () => {
  it('converts simple snake_case', () => {
    expect(snakeToCamel('user_id')).toBe('userId');
    expect(snakeToCamel('created_at')).toBe('createdAt');
    expect(snakeToCamel('portfolio_id')).toBe('portfolioId');
  });

  it('handles already camelCase', () => {
    expect(snakeToCamel('userId')).toBe('userId');
  });

  it('handles single word', () => {
    expect(snakeToCamel('id')).toBe('id');
  });
});

describe('toSnake', () => {
  it('transforms all keys from camelCase to snake_case', () => {
    const row = {
      id: '123',
      userId: 'u1',
      createdAt: '2024-01-01',
      riskLevel: 'high',
    };
    const result = toSnake(row);
    expect(result).toEqual({
      id: '123',
      user_id: 'u1',
      created_at: '2024-01-01',
      risk_level: 'high',
    });
  });

  it('preserves values unchanged', () => {
    const row = { riskWarnings: ['a', 'b'], amount: 100.5, isActive: true };
    const result = toSnake(row);
    expect(result.risk_warnings).toEqual(['a', 'b']);
    expect(result.amount).toBe(100.5);
    expect(result.is_active).toBe(true);
  });
});

describe('toCamel', () => {
  it('transforms all keys from snake_case to camelCase', () => {
    const body = { user_id: 'u1', created_at: '2024-01-01', risk_level: 'high' };
    const result = toCamel(body);
    expect(result).toEqual({
      userId: 'u1',
      createdAt: '2024-01-01',
      riskLevel: 'high',
    });
  });
});

describe('toSnakeArray', () => {
  it('transforms array of objects', () => {
    const rows = [
      { id: '1', userId: 'u1' },
      { id: '2', userId: 'u2' },
    ];
    const result = toSnakeArray(rows);
    expect(result).toEqual([
      { id: '1', user_id: 'u1' },
      { id: '2', user_id: 'u2' },
    ]);
  });

  it('handles empty array', () => {
    expect(toSnakeArray([])).toEqual([]);
  });
});
