import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const projectRoot = fileURLToPath(new URL('../../../../', import.meta.url));
dotenv.config({ path: path.join(projectRoot, '.env') });

const optionalEnvUrl = z.preprocess(
  (value) => (value === undefined || value === null ? '' : String(value).trim()),
  z.union([z.literal(''), z.string().url()]).default(''),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().trim().min(1, 'MONGODB_URI is required'),
  TB_TEST_MONGODB_URI: z.string().trim().optional().default(''),
  CLERK_SECRET_KEY: z.string().trim().optional().default(''),
  CLERK_PUBLISHABLE_KEY: z.string().trim().optional().default(''),
  CLERK_WEBHOOK_SECRET: z.string().trim().optional().default(''),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  APP_URL: optionalEnvUrl,
  SHARED_APP_URL: optionalEnvUrl,
  CLERK_AUTHORIZED_PARTIES: z.string().trim().optional().default(''),
  GEMINI_API_KEY: z.string().trim().optional().default(''),
  GROQ_API_KEY: z.string().trim().min(1).optional(),
  GROQ_MODEL: z.string().trim().default('llama-3.3-70b-versatile'),
  GITHUB_TOKEN: z.string().trim().optional().default(''),
  CLOUDINARY_CLOUD_NAME: z.string().trim().optional().default(''),
  CLOUDINARY_API_KEY: z.string().trim().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().trim().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const messages = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid TalentBridge environment configuration:\n${messages}\nCopy .env.example to .env and set the required values.`);
}

export const env = Object.freeze(parsed.data);