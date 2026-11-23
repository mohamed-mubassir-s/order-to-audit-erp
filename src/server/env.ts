import { envSchema, type Env } from '@/schemas/env.schema';

function validateEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Invalid environment variables:', JSON.stringify(result.error.format(), null, 2));
    throw new Error('Invalid environment configuration. Check your .env file against .env.example.');
  }
  return result.data;
}

export const env: Env = validateEnv();
