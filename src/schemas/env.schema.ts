import { z } from 'zod';

const DEV_DEFAULT_SECRET = 'default-dev-session-secret-must-be-changed-in-production-12345';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().optional(),
    SESSION_SECRET: z
      .string()
      .min(32, 'SESSION_SECRET must be at least 32 characters long')
      .optional(),
    ALLOW_DEMO_SEED: z
      .preprocess((val) => val === 'true' || val === true, z.boolean())
      .default(false),
  })
  .refine(
    (data) => {
      // If TEST_DATABASE_URL is provided, it MUST NOT equal DATABASE_URL
      if (data.TEST_DATABASE_URL && data.TEST_DATABASE_URL === data.DATABASE_URL) {
        return false;
      }
      return true;
    },
    {
      message: 'TEST_DATABASE_URL must not equal DATABASE_URL to prevent accidental truncation or corruption of dev data.',
      path: ['TEST_DATABASE_URL'],
    }
  )
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.SESSION_SECRET) {
        ctx.addIssue({
          code: 'custom',
          message: 'SESSION_SECRET is required in production',
          path: ['SESSION_SECRET'],
        });
      } else if (data.SESSION_SECRET === DEV_DEFAULT_SECRET) {
        ctx.addIssue({
          code: 'custom',
          message: 'SESSION_SECRET must not be the placeholder in production',
          path: ['SESSION_SECRET'],
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    SESSION_SECRET: data.SESSION_SECRET ?? DEV_DEFAULT_SECRET,
  }));

export type Env = z.infer<typeof envSchema>;

