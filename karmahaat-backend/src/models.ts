import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';

// ---------- Product ----------
const productSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    category: { type: String, required: true, index: true },
    tags: { type: [String], default: [] },
    images: { type: [String], default: [] },
    kcPrice: { type: Number, required: true, min: 0 },
    pricePaise: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    // A product goes live only with images, stock, KC value and rupee price (PRD 10.1).
    status: { type: String, enum: ['draft', 'live', 'hidden'], default: 'draft', index: true },
    warranty: { type: String, default: '' },
    returnTerms: { type: String, default: 'Damaged or wrong items can be reported within 48 hours.' },
    partner: { type: String, default: '' },
    gstRatePct: { type: Number, default: 18 },
    hsnCode: { type: String, default: '' },
    maxPerUser: { type: Number, default: null }, // laptop: 1 (PRD 10.10)
    requiresApproval: { type: Boolean, default: false }, // laptop: ops approve before confirming
    deliverable: { type: Boolean, default: true }, // lunch coupons: false
    soldCount: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export type ProductT = InferSchemaType<typeof productSchema> & { _id: mongoose.Types.ObjectId };
export const Product = mongoose.model('Product', productSchema);

// ---------- Store settings (one document) ----------
const settingsSchema = new Schema(
  {
    _id: { type: String, default: 'store' },
    deliveryChargeKc: { type: Number, default: 50 },
    deliveryChargePaise: { type: Number, default: 5000 },
    officeName: { type: String, default: 'Karmaverse office' },
    officeAddress: { type: String, default: '[office address]' },
    officeHours: { type: String, default: 'Mon to Fri, 10 am to 6 pm' },
    collectionDays: { type: Number, default: 7 },
  },
  { timestamps: true },
);
export type SettingsT = InferSchemaType<typeof settingsSchema>;
export const Settings = mongoose.model('Settings', settingsSchema);

// ---------- Serviceable PIN codes ----------
const pinSchema = new Schema({
  pin: { type: String, required: true, unique: true },
  serviceable: { type: Boolean, default: true },
  state: { type: String, default: '' },
});
export const PinCode = mongoose.model('PinCode', pinSchema);

// ---------- Order ----------
export const ORDER_STATUSES = [
  'pending_payment', // internal: stock and KC held, waiting for money. Not shown to the user.
  'payment_failed', // internal: everything released. Not shown to the user.
  'placed',
  'confirmed',
  'packed',
  'ready_for_collection',
  'shipped',
  'collected',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, required: true },
    slug: String,
    name: String,
    image: String,
    qty: { type: Number, required: true },
    // Price snapshot: placed orders keep the old price (PRD 10.10).
    kcPrice: { type: Number, required: true },
    pricePaise: { type: Number, required: true },
    gstRatePct: Number,
    hsnCode: String,
  },
  { _id: false },
);

const historySchema = new Schema(
  { status: String, at: { type: Date, default: Date.now }, by: String, note: String },
  { _id: false },
);

const refundSchema = new Schema({
  kc: { type: Number, default: 0 },
  paise: { type: Number, default: 0 },
  // pending -> done | failed (retried by the job)
  kcStatus: { type: String, enum: ['none', 'pending', 'done', 'failed'], default: 'none' },
  moneyStatus: { type: String, enum: ['none', 'pending', 'started', 'failed'], default: 'none' },
  razorpayRefundId: String,
  reason: String,
  by: String,
  error: String,
  createdAt: { type: Date, default: Date.now },
});

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    idempotencyKey: { type: String, required: true },
    // Same user + same cart while an order is in flight = the same order (two phones, PRD test 6).
    dedupeKey: { type: String },
    items: { type: [orderItemSchema], required: true },
    fulfilment: { type: String, enum: ['collect', 'deliver'], required: true },
    address: {
      name: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      pin: String,
    },
    totals: {
      itemsKc: Number,
      itemsPaise: Number,
      deliveryKc: Number,
      deliveryPaise: Number,
      totalKc: Number,
      totalPaise: Number,
      kcUsed: Number,
      moneyPaise: Number,
    },
    payment: {
      mode: { type: String, enum: ['kc', 'money', 'both'] },
      kcHoldId: String,
      kcCaptured: { type: Boolean, default: false },
      kcReleased: { type: Boolean, default: false },
      razorpayOrderId: { type: String, index: true },
      razorpayPaymentId: String,
      method: String,
      failureReason: String,
      paidAt: Date,
    },
    status: { type: String, enum: ORDER_STATUSES, required: true, index: true },
    requiresApproval: { type: Boolean, default: false },
    approvedBy: String,
    cancelReason: String,
    invoiceNumber: String,
    history: { type: [historySchema], default: [] },
    refunds: { type: [refundSchema], default: [] },
    readyAt: Date,
  },
  { timestamps: true },
);
orderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
orderSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
orderSchema.index({ status: 1, createdAt: 1 });
type OrderBase = InferSchemaType<typeof orderSchema>;
export interface OrderTotals {
  itemsKc: number;
  itemsPaise: number;
  deliveryKc: number;
  deliveryPaise: number;
  totalKc: number;
  totalPaise: number;
  kcUsed: number;
  moneyPaise: number;
}
export type OrderT = Omit<OrderBase, 'totals' | 'payment'> & {
  _id: mongoose.Types.ObjectId;
  totals: OrderTotals;
  payment: NonNullable<OrderBase['payment']>;
};
export type OrderDoc = HydratedDocument<InferSchemaType<typeof orderSchema>>;
export const Order = mongoose.model('Order', orderSchema);

// ---------- Counters (order and invoice numbers) ----------
const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mongoose.model('Counter', counterSchema);

export async function nextSeq(name: string): Promise<number> {
  const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return c!.seq;
}

// ---------- Audit log (every admin change, PRD 10.9) ----------
const auditSchema = new Schema(
  {
    actor: { type: String, required: true },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: String,
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    reason: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const AuditLog = mongoose.model('AuditLog', auditSchema);

// ---------- Tracking events (PRD 10.8) ----------
const eventSchema = new Schema(
  {
    name: { type: String, required: true, index: true },
    source: { type: String, enum: ['frontend', 'backend'], required: true },
    userId: String,
    props: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
eventSchema.index({ createdAt: 1 });
export const Event = mongoose.model('Event', eventSchema);

// ---------- Sent notifications (send-once guard, PRD test 13) ----------
const notificationSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    userId: String,
    template: String,
    channels: [String],
    payload: Schema.Types.Mixed,
    error: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const Notification = mongoose.model('Notification', notificationSchema);

// ---------- Mock KC wallet (KARMAVERSE_MODE=mock only) ----------
const mockWalletSchema = new Schema({
  userId: { type: String, required: true, unique: true },
  balance: { type: Number, required: true },
  holds: [{ _id: false, id: String, key: String, amount: Number, status: String }],
  credits: [{ _id: false, key: String, amount: Number }],
});
export const MockWallet = mongoose.model('MockWallet', mockWalletSchema);

export async function getSettings(): Promise<SettingsT> {
  const s = await Settings.findOneAndUpdate({ _id: 'store' }, { $setOnInsert: { _id: 'store' } }, { upsert: true, returnDocument: 'after' }).lean();
  return s as SettingsT;
}
