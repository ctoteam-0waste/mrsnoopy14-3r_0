import 'dotenv/config';
import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  // MongoDB must run as a replica set: order placement uses transactions.
  MONGO_URI: z.string().default('mongodb://localhost:27017/karmahaat?replicaSet=rs0'),
  PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),
  APP_DEEP_LINK_BASE: z.string().default('karmaverse://haat'),

  // Karmaverse login, KC wallet, subscription and notifications.
  // mock = local fake wallet and "Bearer dev:<userId>[:admin]" tokens, for development and tests.
  KARMAVERSE_MODE: z.enum(['mock', 'live']).default('mock'),
  KARMAVERSE_API_URL: z.string().default(''),
  KARMAVERSE_API_KEY: z.string().default(''),
  KARMAVERSE_JWKS_URL: z.string().default(''),
  KARMAVERSE_JWT_SECRET: z.string().default(''),
  KARMAVERSE_JWT_ISSUER: z.string().optional(),
  KARMAVERSE_ADMIN_ROLE: z.string().default('haat_admin'),
  ADMIN_USER_IDS: z.string().default(''),
  MOCK_START_BALANCE_KC: z.coerce.number().default(2450),
  MOCK_SUBSCRIBER_IDS: z.string().default(''),

  // Razorpay. mock = fake gateway that signs like the real one.
  RAZORPAY_MODE: z.enum(['mock', 'live']).default('mock'),
  RAZORPAY_KEY_ID: z.string().default('rzp_test_mock'),
  RAZORPAY_KEY_SECRET: z.string().default('mock_secret'),
  RAZORPAY_WEBHOOK_SECRET: z.string().default('mock_webhook_secret'),
  PAYMENT_TIMEOUT_MINUTES: z.coerce.number().default(15),

  // Seller details for the invoice and store footer (PRD 10.11).
  SELLER_NAME: z.string().default('3RZW [legal name to confirm]'),
  SELLER_ADDRESS: z.string().default('[registered address]'),
  SELLER_STATE: z.string().default('Karnataka'),
  SELLER_GSTIN: z.string().default('[GSTIN]'),
  SUPPORT_EMAIL: z.string().default('support@example.com'),
  SUPPORT_PHONE: z.string().default('[support phone]'),
  GRIEVANCE_OFFICER_NAME: z.string().default('[grievance officer]'),
  GRIEVANCE_OFFICER_EMAIL: z.string().default('grievance@example.com'),
});

export const config = Env.parse(process.env);

if (config.NODE_ENV === 'production') {
  if (config.KARMAVERSE_MODE !== 'live' || config.RAZORPAY_MODE !== 'live') {
    throw new Error('Production must run with KARMAVERSE_MODE=live and RAZORPAY_MODE=live');
  }
}

export const adminUserIds = new Set(config.ADMIN_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean));
