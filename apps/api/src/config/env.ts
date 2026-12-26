import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load apps/api/.env or root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const envSchema = z.object({
  DATABASE_URL: z.string().optional().default(''),
  JWT_SECRET: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-2.0-flash'),
  REDIS_URL: z.string().optional().default(''),
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(100).default(3000),
  DEMO_MATCH_AUTO_START: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  ADMIN_NAME: z.string().default('Krikbuzz Admin'),
  ADMIN_EMAIL: z.string().email().default('admin@example.com'),
  ADMIN_PASSWORD: z.string().optional().default(''),
  MODERATION_FALLBACK_POLICY: z.enum(['heuristic', 'allow', 'block']).default('heuristic'),
});

export type EnvConfig = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
  throw new Error('Invalid environment configuration');
}

export const env: EnvConfig = parsed.data;

if (env.NODE_ENV === 'production' && env.JWT_SECRET.length < 16) {
  console.error('❌ JWT_SECRET (min 16 chars) must be explicitly set in production!');
  process.exit(1);
}
