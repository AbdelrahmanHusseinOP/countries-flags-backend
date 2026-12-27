import { describe, expect, it } from 'vitest';

import { isApiKeyValid } from '../../src/context.js';
import { formatError, INTERNAL_ERROR_MESSAGE, isConstraintViolation } from '../../src/errors.js';

describe('formatError', () => {
  it('keeps client errors and strips the stack trace', () => {
    expect(
      formatError({
        message: 'Country ZZ not found',
        extensions: { code: 'NOT_FOUND', stacktrace: ['at secret.ts:1'] },
      }),
    ).toEqual({ message: 'Country ZZ not found', extensions: { code: 'NOT_FOUND' } });
  });

  it('masks Neo4j and unexpected errors', () => {
    const masked = formatError({
      message: 'Neo4jError: Invalid input near MATCH (c:Country)',
      path: ['countries'],
      extensions: { code: 'INTERNAL_SERVER_ERROR', stacktrace: ['Neo4jError ...'] },
    });
    expect(masked).toEqual({
      message: INTERNAL_ERROR_MESSAGE,
      path: ['countries'],
      extensions: { code: 'INTERNAL_SERVER_ERROR' },
    });
    expect(JSON.stringify(masked)).not.toContain('MATCH');
  });
});

describe('isConstraintViolation', () => {
  it('recognises the Neo4j constraint error code', () => {
    expect(
      isConstraintViolation({ code: 'Neo.ClientError.Schema.ConstraintValidationFailed' }),
    ).toBe(true);
    expect(isConstraintViolation(new Error('boom'))).toBe(false);
  });
});

describe('isApiKeyValid', () => {
  it('accepts only the exact key', () => {
    expect(isApiKeyValid('key-0123456789abcdef', 'key-0123456789abcdef')).toBe(true);
    expect(isApiKeyValid('key-0123456789abcdeX', 'key-0123456789abcdef')).toBe(false);
    expect(isApiKeyValid('short', 'key-0123456789abcdef')).toBe(false);
    expect(isApiKeyValid(undefined, 'key-0123456789abcdef')).toBe(false);
  });
});
