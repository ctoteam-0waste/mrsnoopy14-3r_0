import 'dotenv/config';
import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  // MongoDB must run as a replica set: order placement uses transactions.
  MONGO_URI: z.string().default('mongodb://localhost:27017/karmahaat?replicaSet=rs0'),
  PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),
  /** This API's own public address, used for locally stored image URLs. */
  PUBLIC_API_URL: z.string().default(''),
  /** Browser origins allowed to call the API, comma separated. "*" allows any (development only). */
  CORS_ORIGINS: z.string().default('*'),

  // Product images. local = files in UPLOAD_DIR served at /uploads (development).
  // s3 = any S3-compatible store (AWS S3, Cloudflare R2, DigitalOcean Spaces).
  STORAGE_MODE: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().default('uploads'),
  S3_BUCKET: z.string().default(''),
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: z.string().default(''),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  /** Public address of the bucket or its CDN, e.g. https://cdn.example.com */
  S3_PUBLIC_URL: z.string().default(''),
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
  /**
   * How the KC-paid share is taxed on the invoice. WAITING ON THE CA.
   * full_price = GST on the full rupee price, KC shown as a payment method (safer default).
   * discount   = KC is a discount: GST only on the money actually paid.
   */
  INVOICE_KC_TREATMENT: z.enum(['full_price', 'discount']).default('full_price'),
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
  if (config.STORAGE_MODE !== 's3' || !config.S3_BUCKET || !config.S3_PUBLIC_URL) {
    throw new Error('Production must store images in S3-compatible storage: set STORAGE_MODE=s3, S3_BUCKET and S3_PUBLIC_URL');
  }
  const placeholders = (['SELLER_NAME', 'SELLER_ADDRESS', 'SELLER_GSTIN', 'GRIEVANCE_OFFICER_NAME'] as const).filter((k) => !config[k].trim() || /\[.*\]/.test(config[k]));
  if (placeholders.length) {
    throw new Error(`Production invoices need real seller details: set ${placeholders.join(', ')}`);
  }
  if (config.CORS_ORIGINS.trim() === '*') {
    throw new Error('Production must list the allowed browser origins in CORS_ORIGINS');
  }
}

export const publicApiUrl = (config.PUBLIC_API_URL || `http://localhost:${config.PORT}`).replace(/\/$/, '');

export const adminUserIds = new Set(config.ADMIN_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean));
