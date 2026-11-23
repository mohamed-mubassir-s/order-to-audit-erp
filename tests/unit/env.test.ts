import { describe, it, expect } from 'vitest';
import { envSchema } from '@/schemas/env.schema';

describe('Environment Variable Validation (Zod)', () => {
  it('validates a correct configuration with distinct dev and test database URLs', () => {
    const valid = {
      DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/dev_db',
      TEST_DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/test_db',
      SESSION_SECRET: '32-character-minimum-secret-key-for-auth',
      NODE_ENV: 'development',
    };
    const parsed = envSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it('strictly rejects when TEST_DATABASE_URL equals DATABASE_URL', () => {
    const invalid = {
      DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/same_db',
      TEST_DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/same_db',
      SESSION_SECRET: '32-character-minimum-secret-key-for-auth',
      NODE_ENV: 'test',
    };
    const parsed = envSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0].message).toContain('TEST_DATABASE_URL must not equal DATABASE_URL');
    }
  });

  it('rejects SESSION_SECRET shorter than 32 characters', () => {
    const invalid = {
      DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/dev_db',
      SESSION_SECRET: 'too-short',
    };
    const parsed = envSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});
