import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import type {
  DashboardSummary,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentAttempt,
  PublicSnapPayload,
  RealtimeEventMessage,
  UserRole,
} from './types/domain.ts';
import {
  ALLOWED_ORDER_TRANSITIONS,
  generateQrToken,
  getRolePermissions,
  hashPassword,
  loadDatabase,
  sanitizeUser,
  saveDatabase,
  signWebhookPayload,
  verifyPassword,
  verifyWebhookSignature,
  type StoredUser,
} from './store.ts';
import {
  createMidtransSnapTransaction,
  extractSafeMidtransError,
  fetchMidtransTransactionStatus,
  getMidtransPublicConfig,
  mapMidtransStatus,
  parseMidtransGrossAmount,
  verifyMidtransNotificationSignature,
} from './services/midtrans.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const allowDevSimulation =
  !isProduction && String(process.env.ENABLE_DEV_PAYMENT_SIMULATION || '').toLowerCase() === 'true';

const db = loadDatabase();
if (!Array.isArray(db.idempotencyKeys)) {
  db.idempotencyKeys = [];
}

// Per-order / per-payment concurrency guard (for single-instance JSON store)
// NOTE: Multi-instance production deployments require a transactional SQL DB (e.g. MySQL) with row-level locks.
const paymentProcessingLocks = new Set<string>();

async function withPaymentLock<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
  if (paymentProcessingLocks.has(key)) return null;
  paymentProcessingLocks.add(key);
  try {
    return await fn();
  } finally {
    paymentProcessingLocks.delete(key);
  }
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// CORS for split deployment (Frontend on Vercel, Backend on VPS).
// Set CORS_ORIGIN in backend/.env (comma-separated, e.g. "https://kala-rasa.vercel.app,http://localhost:5173").
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/$/, '') : '';
  const allowOrigin =
    origin &&
    (allowedOrigins.includes(origin) ||
      (!isProduction && allowedOrigins.length === 0) ||
      allowedOrigins.includes('*'));

  if (allowOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  if (req.method === 'OPTIONS') {
    res.status(origin && !allowOrigin ? 403 : 204).end();
    return;
  }
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Broadcast real-time events to all connected module clients
function broadcastEvent(
  event: RealtimeEventMessage['event'],
  payload: RealtimeEventMessage['payload']
): void {
  const message: RealtimeEventMessage = {
    event,
    payload,
    timestamp: new Date().toISOString(),
  };
  const data = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

wss.on('connection', (socket) => {
  const welcome: RealtimeEventMessage = {
    event: 'Connected',
    payload: { message: 'Terhubung ke server realtime Kala Rasa.' },
    timestamp: new Date().toISOString(),
  };
  socket.send(JSON.stringify(welcome));
});

function dateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function nextQueueNumber(): string {
  const today = new Date().toISOString().slice(0, 10);
  if (db.lastResetDate !== today) {
    db.lastResetDate = today;
    db.sequence.queue = 1;
  } else {
    db.sequence.queue += 1;
  }
  return `A${String(db.sequence.queue).padStart(3, '0')}`;
}

function nextOrderNumber(): string {
  db.sequence.order += 1;
  return `ORD-${dateStamp()}-${String(db.sequence.order).padStart(4, '0')}`;
}

function nextInvoiceNumber(): string {
  db.sequence.invoice += 1;
  return `INV-${dateStamp()}-${String(db.sequence.invoice).padStart(4, '0')}`;
}

function hydrateOrder(order: Order): Order {
  const payment = db.payments.find((p) => p.orderId === order.id) || order.payment || null;
  return { ...order, payment };
}

function persistAndEmit(
  event: RealtimeEventMessage['event'],
  payload: RealtimeEventMessage['payload']
): void {
  saveDatabase(db);
  broadcastEvent(event, payload);
}

// Authentication helpers
interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

function getBearerUser(req: Request): { user: StoredUser; token: string } | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId && u.isActive);
  if (!user) return null;
  return { user, token };
}

function requireAuth(allowedRoles?: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const auth = getBearerUser(req);
    if (!auth) {
      res.status(401).json({ message: 'Sesi tidak valid. Silakan login kembali.' });
      return;
    }
    if (allowedRoles && !allowedRoles.includes(auth.user.role)) {
      res.status(403).json({ message: 'Anda tidak memiliki izin untuk mengakses fitur ini.' });
      return;
    }
    req.authUser = auth.user;
    req.authToken = auth.token;
    next();
  };
}

// -----------------------------------------------------------------------------
// AUTH ROUTES
// -----------------------------------------------------------------------------
const loginSchema = z.object({
  email: z.string().email('Email tidak valid'),
  password: z.string().min(1, 'Kata sandi wajib diisi'),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: parsed.error.issues[0]?.message || 'Data login tidak valid.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ message: 'Email atau kata sandi salah.' });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ message: 'Akun Anda sedang dinonaktifkan. Hubungi administrator.' });
    return;
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions.push({ token, userId: user.id, createdAt: new Date().toISOString() });
  saveDatabase(db);
  res.json({
    ...sanitizeUser(user),
    token,
    permissions: getRolePermissions(db, user.role),
  });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const auth = getBearerUser(req);
  if (auth) {
    db.sessions = db.sessions.filter((s) => s.token !== auth.token);
    saveDatabase(db);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth(), (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.json({
    ...sanitizeUser(user),
    token: req.authToken,
    permissions: getRolePermissions(db, user.role),
  });
});

// -----------------------------------------------------------------------------
// PUBLIC MENU, TABLES & DISPLAY QUEUE
// -----------------------------------------------------------------------------
app.get('/api/menu', (_req, res) => {
  const categories = [...db.categories]
    .filter((c) => c.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const products = [...db.products].sort((a, b) => {
    if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  res.json({ categories, products });
});

app.get('/api/tables', (_req, res) => {
  res.json({ tables: [...db.tables].sort((a, b) => a.number.localeCompare(b.number)) });
});

app.get('/api/tables/by-token/:token', (req, res) => {
  const table = db.tables.find((t) => t.qrToken === req.params.token);
  if (!table) {
    res.status(404).json({ message: 'QR Code meja tidak dikenali atau sudah diperbarui.' });
    return;
  }
  if (table.status === 'inactive') {
    res.status(403).json({ message: 'Meja ini sedang tidak aktif untuk pemesanan.' });
    return;
  }
  res.json({ table });
});

app.get('/api/display/queue', (_req, res) => {
  const now = Date.now();
  const activeOrders = db.orders
    .filter((o) => o.orderStatus !== 'awaiting_payment' && o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded')
    .map(hydrateOrder);

  const processing = activeOrders
    .filter((o) => o.orderStatus === 'pending' || o.orderStatus === 'processing')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const ready = activeOrders
    .filter((o) => o.orderStatus === 'ready' || o.orderStatus === 'delivering')
    .sort((a, b) => {
      const aCall = a.calledAt ? new Date(a.calledAt).getTime() : 0;
      const bCall = b.calledAt ? new Date(b.calledAt).getTime() : 0;
      return bCall - aCall;
    });

  const completed = activeOrders
    .filter((o) => o.orderStatus === 'completed' && now - new Date(o.updatedAt).getTime() < 4 * 3600_000)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 8);

  res.json({ processing, ready, completed, serverTime: new Date().toISOString() });
});

// -----------------------------------------------------------------------------
// PAYMENT GATEWAY PUBLIC CONFIG (NO SECRETS EXPOSED)
// -----------------------------------------------------------------------------
app.get('/api/payments/config', (_req, res) => {
  const cfg = getMidtransPublicConfig();
  res.json({
    ...cfg,
    devSimulationEnabled: allowDevSimulation,
  });
});

// -----------------------------------------------------------------------------
// ORDER CREATION & MIDTRANS SNAP INTEGRATION (AUTHORITATIVE PRICING + IDEMPOTENCY)
// -----------------------------------------------------------------------------
const createOrderSchema = z.object({
  source: z.enum(['qr', 'cashier']),
  orderType: z.enum(['dine_in', 'takeaway']),
  tableToken: z.string().nullable().optional(),
  tableId: z.string().nullable().optional(),
  customerName: z.string().trim().min(1, 'Nama pemesan wajib diisi').max(80).optional(),
  notes: z.string().max(300).optional(),
  paymentMethod: z.enum(['qris', 'ewallet', 'cash', 'card']),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(99),
        notes: z.string().max(200).optional(),
      })
    )
    .min(1, 'Keranjang pesanan masih kosong.'),
});

function buildPublicSnapPayload(payment: Payment): PublicSnapPayload | null {
  if (!payment.snapToken || !payment.midtransOrderId) return null;
  return {
    token: payment.snapToken,
    redirectUrl: payment.snapRedirectUrl || '',
    midtransOrderId: payment.midtransOrderId,
    clientKey: (process.env.VITE_MIDTRANS_CLIENT_KEY || process.env.MIDTRANS_CLIENT_KEY || '').trim(),
    isProduction: String(process.env.MIDTRANS_IS_PRODUCTION || '').toLowerCase() === 'true',
    expiresAt: payment.expiresAt || new Date(Date.now() + 15 * 60_000).toISOString(),
  };
}

function getRequestOrigin(req: Request): string | undefined {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && /^https?:\/\//i.test(origin)) {
    return origin;
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || (isProduction ? 'https' : 'http');
  if (typeof host === 'string' && host.trim()) {
    return `${String(proto).split(',')[0].trim()}://${host.split(',')[0].trim()}`;
  }
  return undefined;
}

app.post('/api/orders', async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: parsed.error.issues[0]?.message || 'Data pesanan tidak valid.' });
    return;
  }

  const input = parsed.data;
  const auth = getBearerUser(req);

  // Cashier orders require waiter or admin authentication
  if (input.source === 'cashier') {
    if (!auth || (auth.user.role !== 'waiter' && auth.user.role !== 'admin')) {
      res.status(401).json({ message: 'Login sebagai pelayan atau admin untuk membuat pesanan kasir.' });
      return;
    }
  }

  // Idempotency guard: return existing order & Snap token without creating duplicates
  if (input.idempotencyKey) {
    const existingIdem = (db.idempotencyKeys || []).find((k) => k.key === input.idempotencyKey);
    if (existingIdem) {
      const existingOrder = db.orders.find((o) => o.id === existingIdem.orderId);
      const existingPayment = db.payments.find((p) => p.id === existingIdem.paymentId);
      if (existingOrder && existingPayment) {
        res.status(200).json({
          order: hydrateOrder(existingOrder),
          payment: existingPayment,
          snap: buildPublicSnapPayload(existingPayment),
          duplicateIgnored: true,
        });
        return;
      }
    }
  }

  // Resolve and validate table
  let resolvedTable = null;
  if (input.source === 'qr') {
    if (!input.tableToken) {
      res.status(422).json({ message: 'Token QR meja tidak ditemukan.' });
      return;
    }
    resolvedTable = db.tables.find((t) => t.qrToken === input.tableToken);
    if (!resolvedTable || resolvedTable.status === 'inactive') {
      res.status(404).json({ message: 'QR meja tidak valid atau sudah diganti.' });
      return;
    }
  } else if (input.orderType === 'dine_in') {
    if (!input.tableId) {
      res.status(422).json({ message: 'Pilih meja untuk pesanan makan di tempat (Dine-in).' });
      return;
    }
    resolvedTable = db.tables.find((t) => t.id === input.tableId && t.status !== 'inactive');
    if (!resolvedTable) {
      res.status(404).json({ message: 'Meja yang dipilih tidak tersedia.' });
      return;
    }
  }

  // Recompute items and pricing strictly from backend products
  const orderItems: OrderItem[] = [];
  const orderId = `ord-${crypto.randomBytes(6).toString('hex')}`;
  for (let i = 0; i < input.items.length; i += 1) {
    const reqItem = input.items[i];
    const product = db.products.find((p) => p.id === reqItem.productId);
    if (!product) {
      res.status(422).json({ message: 'Salah satu menu tidak ditemukan.' });
      return;
    }
    if (!product.isAvailable) {
      res.status(422).json({ message: `${product.name} sedang tidak tersedia.` });
      return;
    }
    if (product.stock !== null && product.stock < reqItem.quantity) {
      res.status(422).json({
        message: `Stok ${product.name} tersisa ${product.stock} porsi.`,
      });
      return;
    }
    orderItems.push({
      id: `${orderId}-item-${i + 1}`,
      productId: product.id,
      productName: product.name,
      unitPrice: product.price,
      quantity: reqItem.quantity,
      subtotal: product.price * reqItem.quantity,
      notes: (reqItem.notes || '').trim(),
    });
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.subtotal, 0);
  const serviceCharge = input.orderType === 'dine_in' ? Math.round(subtotal * 0.05) : 0;
  const taxAmount = Math.round((subtotal + serviceCharge) * 0.1);
  const totalAmount = subtotal + serviceCharge + taxAmount;
  const nowIso = new Date().toISOString();

  const orderNumber = nextOrderNumber();
  const invoiceNumber = nextInvoiceNumber();

  // QR orders with digital payment wait for validated Midtrans webhook before becoming active in kitchen
  const needsGateway =
    input.source === 'qr' && (input.paymentMethod === 'qris' || input.paymentMethod === 'ewallet');
  const queueNumber = needsGateway ? '-' : nextQueueNumber();
  const initialOrderStatus: OrderStatus = needsGateway ? 'awaiting_payment' : 'pending';
  const initialPaymentStatus: Payment['status'] = needsGateway ? 'pending' : 'paid';

  // Decrement stock immediately for confirmed cashier POS orders
  if (!needsGateway) {
    for (const item of orderItems) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product && product.stock !== null) {
        product.stock = Math.max(0, product.stock - item.quantity);
        if (product.stock === 0) product.isAvailable = false;
      }
    }
  }

  const payment: Payment = {
    id: `pay-${crypto.randomBytes(6).toString('hex')}`,
    orderId,
    invoiceNumber,
    method: input.paymentMethod,
    provider: needsGateway ? 'midtrans' : 'pos',
    amount: totalAmount,
    currency: 'IDR',
    status: initialPaymentStatus,
    midtransOrderId: null,
    midtransTransactionId: null,
    snapToken: null,
    snapRedirectUrl: null,
    fraudStatus: null,
    paymentType: null,
    lastError: null,
    attemptCount: 0,
    attempts: [],
    qrisReference: null,
    qrisPayload: null,
    expiresAt: null,
    paidAt: needsGateway ? null : nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const order: Order = {
    id: orderId,
    orderNumber,
    queueNumber,
    source: input.source,
    orderType: input.orderType,
    tableId: resolvedTable?.id || null,
    tableNumber: resolvedTable?.number || null,
    tableToken: resolvedTable?.qrToken || null,
    customerName:
      input.customerName?.trim() ||
      (resolvedTable ? `Tamu Meja ${resolvedTable.number}` : 'Tamu Walk-in'),
    notes: (input.notes || '').trim(),
    orderStatus: initialOrderStatus,
    paymentStatus: initialPaymentStatus,
    subtotal,
    taxAmount,
    serviceCharge,
    totalAmount,
    assignedWaiterId: input.source === 'cashier' ? auth!.user.id : null,
    assignedWaiterName: input.source === 'cashier' ? auth!.user.name : null,
    calledAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    items: orderItems,
    payment,
    statusHistory: [
      {
        id: `hist-${crypto.randomBytes(4).toString('hex')}`,
        orderId,
        fromStatus: null,
        toStatus: initialOrderStatus,
        changedByName: input.source === 'cashier' ? auth!.user.name : 'Customer QR',
        changedByRole: input.source === 'cashier' ? auth!.user.role : 'customer',
        note: needsGateway
          ? 'Order dibuat. Menunggu pembuatan transaksi & konfirmasi webhook Midtrans.'
          : 'Pesanan kasir lunas & langsung diteruskan ke antrean dapur.',
        createdAt: nowIso,
      },
    ],
  };

  if (resolvedTable && !needsGateway) {
    resolvedTable.status = 'occupied';
    resolvedTable.updatedAt = nowIso;
  }

  // Persist order & payment BEFORE calling external payment gateway
  db.payments.unshift(payment);
  db.orders.unshift(order);
  if (input.idempotencyKey) {
    db.idempotencyKeys = db.idempotencyKeys || [];
    db.idempotencyKeys.unshift({
      key: input.idempotencyKey,
      orderId: order.id,
      paymentId: payment.id,
      createdAt: nowIso,
    });
    // Keep idempotency list bounded
    if (db.idempotencyKeys.length > 500) {
      db.idempotencyKeys = db.idempotencyKeys.slice(0, 500);
    }
  }
  saveDatabase(db);

  if (!needsGateway) {
    broadcastEvent('OrderSentToKitchen', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      queueNumber: order.queueNumber,
      order: hydrateOrder(order),
    });
    if (resolvedTable) {
      broadcastEvent('TableUpdated', { tableId: resolvedTable.id });
    }
    res.status(201).json({ order: hydrateOrder(order), payment, snap: null });
    return;
  }

  // Initiate real Midtrans Snap transaction for QR orders
  const attemptNumber = 1;
  try {
    const snapRes = await createMidtransSnapTransaction({
      order,
      paymentMethod: input.paymentMethod,
      attemptNumber,
      finishRedirectBaseUrl: getRequestOrigin(req),
    });

    const attempt: PaymentAttempt = {
      attemptNumber,
      midtransOrderId: snapRes.midtransOrderId,
      snapToken: snapRes.snapToken,
      snapRedirectUrl: snapRes.snapRedirectUrl,
      status: 'pending',
      errorMessage: null,
      createdAt: new Date().toISOString(),
      expiresAt: snapRes.expiresAt,
    };

    payment.midtransOrderId = snapRes.midtransOrderId;
    payment.qrisReference = snapRes.midtransOrderId;
    payment.snapToken = snapRes.snapToken;
    payment.snapRedirectUrl = snapRes.snapRedirectUrl;
    payment.expiresAt = snapRes.expiresAt;
    payment.attemptCount = attemptNumber;
    payment.attempts = [attempt];
    payment.lastError = null;
    payment.updatedAt = new Date().toISOString();
    order.updatedAt = payment.updatedAt;

    saveDatabase(db);
    broadcastEvent('OrderCreated', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      order: hydrateOrder(order),
    });

    res.status(201).json({
      order: hydrateOrder(order),
      payment,
      snap: {
        token: snapRes.snapToken,
        redirectUrl: snapRes.snapRedirectUrl,
        midtransOrderId: snapRes.midtransOrderId,
        clientKey: snapRes.clientKey,
        isProduction: snapRes.isProduction,
        expiresAt: snapRes.expiresAt,
      } satisfies PublicSnapPayload,
    });
  } catch (err) {
    const safeMsg = extractSafeMidtransError(err);
    console.error('[Midtrans] Failed to create Snap transaction for', order.orderNumber, ':', safeMsg);

    const failedAt = new Date().toISOString();
    payment.status = 'failed';
    payment.lastError = safeMsg;
    payment.attemptCount = attemptNumber;
    payment.attempts = [
      {
        attemptNumber,
        midtransOrderId: `${order.orderNumber}-A${attemptNumber}-FAILED`,
        snapToken: null,
        snapRedirectUrl: null,
        status: 'failed',
        errorMessage: safeMsg,
        createdAt: failedAt,
        expiresAt: null,
      },
    ];
    payment.updatedAt = failedAt;
    order.paymentStatus = 'failed';
    order.updatedAt = failedAt;
    order.statusHistory.push({
      id: `hist-${crypto.randomBytes(4).toString('hex')}`,
      orderId: order.id,
      fromStatus: 'awaiting_payment',
      toStatus: 'awaiting_payment',
      changedByName: 'Midtrans Snap',
      changedByRole: 'system',
      note: `Gagal membuat sesi pembayaran Midtrans: ${safeMsg}`,
      createdAt: failedAt,
    });
    saveDatabase(db);

    res.status(502).json({
      message: `Gagal menghubungkan ke Midtrans: ${safeMsg}. Pesanan Anda tersimpan dan dapat dicoba bayar ulang.`,
      order: hydrateOrder(order),
      payment,
      snap: null,
    });
  }
});

app.get('/api/orders/number/:orderNumber', (req, res) => {
  const order = db.orders.find(
    (o) => o.orderNumber.toUpperCase() === req.params.orderNumber.toUpperCase()
  );
  if (!order) {
    res.status(404).json({ message: 'Nomor pesanan tidak ditemukan.' });
    return;
  }
  res.json({ order: hydrateOrder(order) });
});

// Shared authoritative payment confirmation helper (idempotent & single-execution)
function applyAuthoritativePaymentConfirmation(params: {
  order: Order;
  payment: Payment;
  sourceLabel: string;
  idempotencyKey: string;
  eventType: string;
  payloadSummary: string;
  midtransTransactionId?: string | null;
  fraudStatus?: string | null;
  paymentType?: string | null;
}): { alreadyConfirmed: boolean } {
  const { order, payment } = params;
  const nowIso = new Date().toISOString();

  // Strictly prevent duplicate queue numbers, stock deductions, or broadcasts
  const alreadyConfirmed =
    payment.status === 'paid' && order.paymentStatus === 'paid' && order.queueNumber !== '-';

  payment.status = 'paid';
  if (!payment.paidAt) payment.paidAt = nowIso;
  if (params.midtransTransactionId) payment.midtransTransactionId = params.midtransTransactionId;
  if (params.fraudStatus) payment.fraudStatus = params.fraudStatus;
  if (params.paymentType) payment.paymentType = params.paymentType;
  payment.lastError = null;
  payment.updatedAt = nowIso;

  order.paymentStatus = 'paid';
  order.updatedAt = nowIso;

  if (alreadyConfirmed) {
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey: params.idempotencyKey,
      eventType: params.eventType,
      signatureValid: true,
      payloadSummary: `Duplikat diabaikan (order sudah lunas): ${params.payloadSummary}`,
      duplicateIgnored: true,
      processedAt: nowIso,
    });
    saveDatabase(db);
    return { alreadyConfirmed: true };
  }

  if (order.orderStatus === 'awaiting_payment' || order.orderStatus === 'cancelled') {
    const prev = order.orderStatus;
    if (order.queueNumber === '-') {
      order.queueNumber = nextQueueNumber();
    }
    order.orderStatus = 'pending';

    // Deduct product stock exactly once upon validated settlement
    for (const item of order.items) {
      const product = db.products.find((p) => p.id === item.productId);
      if (product && product.stock !== null) {
        product.stock = Math.max(0, product.stock - item.quantity);
        if (product.stock === 0) product.isAvailable = false;
      }
    }

    if (order.tableId) {
      const tbl = db.tables.find((t) => t.id === order.tableId);
      if (tbl) {
        tbl.status = 'occupied';
        tbl.updatedAt = nowIso;
      }
    }

    order.statusHistory.push({
      id: `hist-${crypto.randomBytes(4).toString('hex')}`,
      orderId: order.id,
      fromStatus: prev,
      toStatus: 'pending',
      changedByName: params.sourceLabel,
      changedByRole: 'system',
      note: `Pembayaran ${payment.invoiceNumber} tervalidasi. Nomor antrean ${order.queueNumber} diterbitkan.`,
      createdAt: nowIso,
    });
  }

  db.paymentWebhooks.unshift({
    id: `wh-${crypto.randomBytes(5).toString('hex')}`,
    paymentId: payment.id,
    idempotencyKey: params.idempotencyKey,
    eventType: params.eventType,
    signatureValid: true,
    payloadSummary: params.payloadSummary,
    duplicateIgnored: false,
    processedAt: nowIso,
  });

  persistAndEmit('PaymentConfirmed', {
    orderId: order.id,
    orderNumber: order.orderNumber,
    queueNumber: order.queueNumber,
    order: hydrateOrder(order),
  });
  broadcastEvent('OrderSentToKitchen', {
    orderId: order.id,
    orderNumber: order.orderNumber,
    queueNumber: order.queueNumber,
    order: hydrateOrder(order),
  });
  if (order.tableId) {
    broadcastEvent('TableUpdated', { tableId: order.tableId });
  }

  return { alreadyConfirmed: false };
}

function findPaymentByMidtransOrderId(midtransOrderId: string): Payment | undefined {
  return db.payments.find(
    (p) =>
      p.midtransOrderId === midtransOrderId ||
      (Array.isArray(p.attempts) && p.attempts.some((a) => a.midtransOrderId === midtransOrderId))
  );
}

// -----------------------------------------------------------------------------
// OFFICIAL MIDTRANS WEBHOOK ENDPOINT
// -----------------------------------------------------------------------------
const midtransWebhookSchema = z.object({
  order_id: z.string().min(1),
  status_code: z.string().min(1),
  gross_amount: z.string().min(1),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  transaction_id: z.string().optional(),
  fraud_status: z.string().optional(),
  payment_type: z.string().optional(),
  currency: z.string().optional(),
  settlement_time: z.string().optional(),
  expiry_time: z.string().optional(),
});

app.post('/api/webhooks/midtrans', async (req, res) => {
  const parsed = midtransWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Payload notifikasi Midtrans tidak valid.' });
    return;
  }

  const notif = parsed.data;
  const sigCheck = verifyMidtransNotificationSignature({
    order_id: notif.order_id,
    status_code: notif.status_code,
    gross_amount: notif.gross_amount,
    signature_key: notif.signature_key,
  });

  const payment = findPaymentByMidtransOrderId(notif.order_id);
  const idempotencyKey = `midtrans:${notif.order_id}:${notif.transaction_status}:${notif.status_code}:${notif.transaction_id || ''}`;

  if (!sigCheck.valid) {
    console.warn('[Midtrans Webhook] Signature rejected for', notif.order_id, ':', sigCheck.reason);
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment?.id || notif.order_id,
      idempotencyKey,
      eventType: `midtrans.${notif.transaction_status}`,
      signatureValid: false,
      payloadSummary: `Signature ditolak (${sigCheck.reason || 'invalid'}) untuk ${notif.order_id}`,
      duplicateIgnored: false,
      processedAt: new Date().toISOString(),
    });
    saveDatabase(db);
    res.status(401).json({ message: sigCheck.reason || 'Signature Midtrans tidak valid.' });
    return;
  }

  if (!payment) {
    res.status(404).json({ message: 'Referensi transaksi tidak ditemukan.' });
    return;
  }

  // Validate currency IDR if provided
  if (notif.currency && notif.currency.toUpperCase() !== 'IDR') {
    res.status(422).json({ message: 'Mata uang transaksi harus IDR.' });
    return;
  }

  // Validate gross_amount matches server-calculated payment amount strictly
  const notifAmount = parseMidtransGrossAmount(notif.gross_amount);
  if (notifAmount === null || notifAmount !== Math.round(payment.amount)) {
    console.warn('[Midtrans Webhook] Amount mismatch for', notif.order_id, 'expected:', payment.amount, 'got:', notif.gross_amount);
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey,
      eventType: `midtrans.${notif.transaction_status}`,
      signatureValid: true,
      payloadSummary: `Nominal tidak cocok untuk ${notif.order_id}: diterima ${notif.gross_amount}, tagihan ${payment.amount}`,
      duplicateIgnored: false,
      processedAt: new Date().toISOString(),
    });
    saveDatabase(db);
    res.status(422).json({ message: 'Nominal gross_amount tidak cocok dengan tagihan server.' });
    return;
  }

  const order = db.orders.find((o) => o.id === payment.orderId);
  if (!order) {
    res.status(404).json({ message: 'Order terkait tidak ditemukan.' });
    return;
  }

  // Concurrent duplicate guard per payment ID
  const lockedResult = await withPaymentLock(`pay:${payment.id}`, async () => {
    // Check idempotency record inside lock
    const duplicate = db.paymentWebhooks.find(
      (w) => w.idempotencyKey === idempotencyKey && w.paymentId === payment.id && w.signatureValid
    );
    if (duplicate) {
      db.paymentWebhooks.unshift({
        id: `wh-${crypto.randomBytes(5).toString('hex')}`,
        paymentId: payment.id,
        idempotencyKey,
        eventType: `midtrans.${notif.transaction_status}`,
        signatureValid: true,
        payloadSummary: `Duplikat Midtrans diabaikan untuk ${notif.order_id}`,
        duplicateIgnored: true,
        processedAt: new Date().toISOString(),
      });
      saveDatabase(db);
      return {
        statusCode: 200,
        body: {
          message: 'Notifikasi duplikat diabaikan (idempotent).',
          duplicateIgnored: true,
        },
      };
    }

    // Authoritatively verify transaction status directly with Midtrans Core API
    let verifiedStatus = notif.transaction_status;
    let verifiedFraud = notif.fraud_status;
    let verifiedType = notif.payment_type;
    let verifiedTxId = notif.transaction_id;

    if (getMidtransPublicConfig().isConfigured) {
      try {
        const coreStatus = await fetchMidtransTransactionStatus(notif.order_id);
        const coreAmount = parseMidtransGrossAmount(coreStatus.gross_amount);
        if (
          coreStatus.order_id !== notif.order_id ||
          coreAmount === null ||
          coreAmount !== Math.round(payment.amount) ||
          (coreStatus.currency && coreStatus.currency.toUpperCase() !== 'IDR')
        ) {
          return {
            statusCode: 422,
            body: { message: 'Verifikasi status Core API Midtrans tidak cocok dengan tagihan.' },
          };
        }
        verifiedStatus = coreStatus.transaction_status;
        verifiedFraud = coreStatus.fraud_status;
        verifiedType = coreStatus.payment_type || verifiedType;
        verifiedTxId = coreStatus.transaction_id || verifiedTxId;
      } catch (err) {
        const safeErr = extractSafeMidtransError(err);
        console.error('[Midtrans Webhook] Core API verify failed:', safeErr);
        // Return 503 so Midtrans retries the webhook cleanly instead of assuming settlement
        return {
          statusCode: 503,
          body: { message: 'Gagal memverifikasi status ke Midtrans Core API. Silakan retry.' },
        };
      }
    }

    const mappedStatus = mapMidtransStatus(verifiedStatus, verifiedFraud);
    const nowIso = new Date().toISOString();

    // Update matching attempt history record
    if (Array.isArray(payment.attempts)) {
      const targetAttempt = payment.attempts.find((a) => a.midtransOrderId === notif.order_id);
      if (targetAttempt) {
        targetAttempt.status = mappedStatus;
      }
    }

    if (mappedStatus === 'paid') {
      applyAuthoritativePaymentConfirmation({
        order,
        payment,
        sourceLabel: 'Midtrans Webhook',
        idempotencyKey,
        eventType: `midtrans.${verifiedStatus}`,
        payloadSummary: `${(verifiedType || 'qris').toUpperCase()} ${notif.order_id} lunas Rp ${payment.amount.toLocaleString('id-ID')}`,
        midtransTransactionId: verifiedTxId || null,
        fraudStatus: verifiedFraud || null,
        paymentType: verifiedType || null,
      });
      return {
        statusCode: 200,
        body: { message: 'Pembayaran Midtrans berhasil dikonfirmasi.', status: 'paid' },
      };
    }

    // Never downgrade an already-paid payment/order from a late pending/expire/cancel notification
    if (payment.status === 'paid' && mappedStatus !== 'refunded') {
      db.paymentWebhooks.unshift({
        id: `wh-${crypto.randomBytes(5).toString('hex')}`,
        paymentId: payment.id,
        idempotencyKey,
        eventType: `midtrans.${verifiedStatus}`,
        signatureValid: true,
        payloadSummary: `Notifikasi status ${verifiedStatus} diabaikan karena ${notif.order_id} sudah lunas`,
        duplicateIgnored: true,
        processedAt: nowIso,
      });
      saveDatabase(db);
      return {
        statusCode: 200,
        body: { message: 'Transaksi sudah lunas; status tidak diubah.', duplicateIgnored: true },
      };
    }

    // Only update active latest attempt status if this notification belongs to the latest midtransOrderId
    if (payment.midtransOrderId === notif.order_id || !payment.midtransOrderId) {
      payment.status = mappedStatus;
      payment.fraudStatus = verifiedFraud || null;
      payment.paymentType = verifiedType || null;
      if (verifiedTxId) payment.midtransTransactionId = verifiedTxId;
      payment.updatedAt = nowIso;
      order.paymentStatus = mappedStatus;
      order.updatedAt = nowIso;
    }

    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey,
      eventType: `midtrans.${verifiedStatus}`,
      signatureValid: true,
      payloadSummary: `${notif.order_id} berstatus ${verifiedStatus}${verifiedFraud ? ` (fraud: ${verifiedFraud})` : ''}`,
      duplicateIgnored: false,
      processedAt: nowIso,
    });
    saveDatabase(db);

    return {
      statusCode: 200,
      body: { message: `Notifikasi Midtrans diproses: ${mappedStatus}.`, status: mappedStatus },
    };
  });

  if (!lockedResult) {
    res.status(409).json({ message: 'Notifikasi transaksi ini sedang diproses. Silakan retry.' });
    return;
  }

  res.status(lockedResult.statusCode).json(lockedResult.body);
});

// -----------------------------------------------------------------------------
// ISOLATED DEV/TEST ONLY SIMULATION (DISABLED IN PRODUCTION)
// -----------------------------------------------------------------------------
function processDevPaymentWebhook(input: {
  idempotencyKey: string;
  paymentId: string;
  status: 'paid' | 'failed' | 'expired';
  amount: number;
  signature: string;
}): { statusCode: number; body: Record<string, unknown> } {
  const signatureValid = verifyWebhookSignature(
    {
      idempotencyKey: input.idempotencyKey,
      paymentId: input.paymentId,
      status: input.status,
      amount: input.amount,
    },
    input.signature
  );

  const payment = db.payments.find((p) => p.id === input.paymentId);
  if (!payment) {
    return { statusCode: 404, body: { message: 'Transaksi pembayaran tidak ditemukan.' } };
  }
  const duplicate = db.paymentWebhooks.find(
    (w) => w.idempotencyKey === input.idempotencyKey && w.paymentId === payment.id
  );
  if (duplicate) {
    const existingOrder = db.orders.find((o) => o.id === payment.orderId);
    return {
      statusCode: 200,
      body: {
        message: 'Webhook duplikat diabaikan (idempotent).',
        duplicateIgnored: true,
        order: existingOrder ? hydrateOrder(existingOrder) : null,
      },
    };
  }
  if (!signatureValid) {
    return { statusCode: 401, body: { message: 'Signature webhook dev tidak valid.' } };
  }
  if (payment.amount !== input.amount) {
    return { statusCode: 422, body: { message: 'Nominal tidak cocok.' } };
  }
  const order = db.orders.find((o) => o.id === payment.orderId);
  if (!order) {
    return { statusCode: 404, body: { message: 'Order terkait tidak ditemukan.' } };
  }

  if (input.status === 'paid') {
    applyAuthoritativePaymentConfirmation({
      order,
      payment,
      sourceLabel: 'Dev Test Webhook',
      idempotencyKey: input.idempotencyKey,
      eventType: 'dev.payment.settled',
      payloadSummary: `[DEV] ${payment.invoiceNumber} lunas Rp ${payment.amount.toLocaleString('id-ID')}`,
    });
  } else {
    payment.status = input.status;
    payment.updatedAt = new Date().toISOString();
    order.paymentStatus = input.status;
    order.updatedAt = payment.updatedAt;
    saveDatabase(db);
  }
  return {
    statusCode: 200,
    body: {
      message: `Simulasi dev diproses: ${input.status}`,
      duplicateIgnored: false,
      order: hydrateOrder(order),
      payment,
    },
  };
}

app.post('/api/webhooks/payment', (req, res) => {
  if (!allowDevSimulation) {
    res.status(403).json({
      message: 'Endpoint simulasi dinonaktifkan. Gunakan /api/webhooks/midtrans.',
    });
    return;
  }
  const schema = z.object({
    idempotencyKey: z.string().min(1),
    paymentId: z.string().min(1),
    status: z.enum(['paid', 'failed', 'expired']),
    amount: z.number().positive(),
    signature: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Payload webhook tidak lengkap.' });
    return;
  }
  const result = processDevPaymentWebhook(parsed.data);
  res.status(result.statusCode).json(result.body);
});

app.post('/api/payments/:id/simulate-webhook', (req, res) => {
  if (!allowDevSimulation) {
    res.status(403).json({
      message:
        'Simulasi pembayaran dinonaktifkan. Gunakan Midtrans Snap Sandbox dan webhook resmi /api/webhooks/midtrans.',
    });
    return;
  }
  const schema = z.object({
    status: z.enum(['paid', 'failed', 'expired']),
    idempotencyKey: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Status simulasi tidak valid.' });
    return;
  }
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    return;
  }
  const idempotencyKey =
    parsed.data.idempotencyKey || `idem-dev-${payment.invoiceNumber}-${parsed.data.status}`;
  const signature = signWebhookPayload({
    idempotencyKey,
    paymentId: payment.id,
    status: parsed.data.status,
    amount: payment.amount,
  });
  const result = processDevPaymentWebhook({
    idempotencyKey,
    paymentId: payment.id,
    status: parsed.data.status,
    amount: payment.amount,
    signature,
  });
  res.status(result.statusCode).json(result.body);
});

// -----------------------------------------------------------------------------
// PAYMENT RETRY (CREATES NEW MIDTRANS SNAP ATTEMPT) & SAFE CANCELLATION
// -----------------------------------------------------------------------------
app.post('/api/orders/:id/retry-payment', async (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  if (order.paymentStatus === 'paid' || order.orderStatus !== 'awaiting_payment') {
    res.status(422).json({ message: 'Pesanan ini sudah dibayar atau tidak lagi menunggu pembayaran.' });
    return;
  }
  const payment = db.payments.find((p) => p.orderId === order.id);
  if (!payment) {
    res.status(404).json({ message: 'Transaksi pembayaran tidak ditemukan.' });
    return;
  }

  const lockedResult = await withPaymentLock(`pay:${payment.id}`, async () => {
    // Check if the previous Midtrans transaction was already settled before creating a new token
    if (payment.midtransOrderId && getMidtransPublicConfig().isConfigured) {
      try {
        const prevStatus = await fetchMidtransTransactionStatus(payment.midtransOrderId);
        const mapped = mapMidtransStatus(prevStatus.transaction_status, prevStatus.fraud_status);
        if (mapped === 'paid') {
          applyAuthoritativePaymentConfirmation({
            order,
            payment,
            sourceLabel: 'Midtrans Status Sync',
            idempotencyKey: `midtrans-sync:${payment.midtransOrderId}:paid`,
            eventType: `midtrans.${prevStatus.transaction_status}`,
            payloadSummary: `Transaksi sebelumnya ${payment.midtransOrderId} sudah lunas.`,
            midtransTransactionId: prevStatus.transaction_id || null,
            fraudStatus: prevStatus.fraud_status || null,
            paymentType: prevStatus.payment_type || null,
          });
          return {
            statusCode: 200,
            body: {
              message: 'Pembayaran sebelumnya sudah terkonfirmasi lunas.',
              alreadyPaid: true,
              order: hydrateOrder(order),
              payment,
              snap: null,
            },
          };
        }
      } catch {
        // Previous attempt may not exist yet on Midtrans (e.g. failed creation); safe to issue new attempt
      }
    }

    const attemptNumber = (payment.attemptCount || 0) + 1;
    try {
      const snapRes = await createMidtransSnapTransaction({
        order,
        paymentMethod: payment.method,
        attemptNumber,
        finishRedirectBaseUrl: getRequestOrigin(req),
      });

      const nowIso = new Date().toISOString();
      const attempt: PaymentAttempt = {
        attemptNumber,
        midtransOrderId: snapRes.midtransOrderId,
        snapToken: snapRes.snapToken,
        snapRedirectUrl: snapRes.snapRedirectUrl,
        status: 'pending',
        errorMessage: null,
        createdAt: nowIso,
        expiresAt: snapRes.expiresAt,
      };

      payment.status = 'pending';
      payment.midtransOrderId = snapRes.midtransOrderId;
      payment.qrisReference = snapRes.midtransOrderId;
      payment.snapToken = snapRes.snapToken;
      payment.snapRedirectUrl = snapRes.snapRedirectUrl;
      payment.expiresAt = snapRes.expiresAt;
      payment.lastError = null;
      payment.attemptCount = attemptNumber;
      payment.attempts = [...(payment.attempts || []), attempt];
      payment.updatedAt = nowIso;

      order.paymentStatus = 'pending';
      order.updatedAt = nowIso;
      order.statusHistory.push({
        id: `hist-${crypto.randomBytes(4).toString('hex')}`,
        orderId: order.id,
        fromStatus: 'awaiting_payment',
        toStatus: 'awaiting_payment',
        changedByName: 'Customer QR',
        changedByRole: 'customer',
        note: `Percobaan pembayaran baru #${attemptNumber} dibuat (${snapRes.midtransOrderId}).`,
        createdAt: nowIso,
      });

      saveDatabase(db);
      return {
        statusCode: 200,
        body: {
          order: hydrateOrder(order),
          payment,
          snap: {
            token: snapRes.snapToken,
            redirectUrl: snapRes.snapRedirectUrl,
            midtransOrderId: snapRes.midtransOrderId,
            clientKey: snapRes.clientKey,
            isProduction: snapRes.isProduction,
            expiresAt: snapRes.expiresAt,
          } satisfies PublicSnapPayload,
        },
      };
    } catch (err) {
      const safeMsg = extractSafeMidtransError(err);
      const failedAt = new Date().toISOString();
      console.error('[Midtrans Retry] Failed for', order.orderNumber, ':', safeMsg);
      payment.status = 'failed';
      payment.lastError = safeMsg;
      payment.attemptCount = attemptNumber;
      payment.attempts = [
        ...(payment.attempts || []),
        {
          attemptNumber,
          midtransOrderId: `${order.orderNumber}-A${attemptNumber}-FAILED`,
          snapToken: null,
          snapRedirectUrl: null,
          status: 'failed',
          errorMessage: safeMsg,
          createdAt: failedAt,
          expiresAt: null,
        },
      ];
      payment.updatedAt = failedAt;
      order.paymentStatus = 'failed';
      order.updatedAt = failedAt;
      saveDatabase(db);
      return {
        statusCode: 502,
        body: {
          message: `Gagal membuat transaksi pembayaran baru: ${safeMsg}`,
          order: hydrateOrder(order),
          payment,
          snap: null,
        },
      };
    }
  });

  if (!lockedResult) {
    res.status(409).json({ message: 'Transaksi pembayaran sedang diproses. Tunggu sebentar.' });
    return;
  }

  res.status(lockedResult.statusCode).json(lockedResult.body);
});

app.post('/api/orders/:id/cancel-payment', async (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  const payment = db.payments.find((p) => p.orderId === order.id);
  if (order.paymentStatus === 'paid' || payment?.status === 'paid') {
    res.status(422).json({
      message: 'Transaksi yang sudah lunas tidak dapat dibatalkan oleh pelanggan.',
    });
    return;
  }
  if (order.orderStatus !== 'awaiting_payment') {
    res.status(422).json({ message: 'Hanya pesanan belum dibayar yang dapat dibatalkan.' });
    return;
  }

  const lockedResult = await withPaymentLock(`pay:${payment?.id || order.id}`, async () => {
    const nowIso = new Date().toISOString();
    const prev = order.orderStatus;
    order.orderStatus = 'cancelled';
    order.paymentStatus = 'expired';
    order.updatedAt = nowIso;
    if (payment) {
      payment.status = 'expired';
      payment.updatedAt = nowIso;
    }
    order.statusHistory.push({
      id: `hist-${crypto.randomBytes(4).toString('hex')}`,
      orderId: order.id,
      fromStatus: prev,
      toStatus: 'cancelled',
      changedByName: 'Customer QR',
      changedByRole: 'customer',
      note: 'Transaksi dibatalkan sebelum pembayaran terkonfirmasi.',
      createdAt: nowIso,
    });
    persistAndEmit('OrderCancelled', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      order: hydrateOrder(order),
    });
    return hydrateOrder(order);
  });

  if (!lockedResult) {
    res.status(409).json({ message: 'Transaksi sedang divalidasi. Coba beberapa saat lagi.' });
    return;
  }

  res.json({ order: lockedResult });
});

// -----------------------------------------------------------------------------
// WAITER / POS & KITCHEN ORDER OPERATIONS
// -----------------------------------------------------------------------------
app.get('/api/orders', requireAuth(['waiter', 'admin', 'kitchen']), (req, res) => {
  const source = typeof req.query.source === 'string' ? req.query.source : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const includeAwaiting = req.query.includeAwaiting === 'true';

  let list = db.orders.map(hydrateOrder);
  if (!includeAwaiting && !status) {
    list = list.filter((o) => o.orderStatus !== 'awaiting_payment');
  }
  if (source === 'qr' || source === 'cashier') {
    list = list.filter((o) => o.source === source);
  }
  if (status) {
    list = list.filter((o) => o.orderStatus === status);
  }
  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ orders: list });
});

app.get('/api/orders/:id', requireAuth(['waiter', 'admin', 'kitchen']), (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  res.json({ order: hydrateOrder(order) });
});

app.get('/api/kitchen/orders', requireAuth(['kitchen', 'admin']), (_req, res) => {
  const orders = db.orders
    .filter((o) => o.orderStatus === 'pending' || o.orderStatus === 'processing' || o.orderStatus === 'ready')
    .map(hydrateOrder)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  res.json({ orders });
});

app.post('/api/orders/:id/assign', requireAuth(['waiter', 'admin']), (req: AuthedRequest, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  const user = req.authUser!;
  order.assignedWaiterId = user.id;
  order.assignedWaiterName = user.name;
  order.updatedAt = new Date().toISOString();
  order.statusHistory.push({
    id: `hist-${crypto.randomBytes(4).toString('hex')}`,
    orderId: order.id,
    fromStatus: order.orderStatus,
    toStatus: order.orderStatus,
    changedByName: user.name,
    changedByRole: user.role,
    note: `Pesanan diambil alih oleh ${user.name}`,
    createdAt: order.updatedAt,
  });
  persistAndEmit('OrderAssigned', {
    orderId: order.id,
    orderNumber: order.orderNumber,
    queueNumber: order.queueNumber,
    order: hydrateOrder(order),
  });
  res.json({ order: hydrateOrder(order) });
});

app.post('/api/orders/:id/call', requireAuth(['waiter', 'kitchen', 'admin']), (req: AuthedRequest, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  order.calledAt = new Date().toISOString();
  order.updatedAt = order.calledAt;
  persistAndEmit('OrderCalled', {
    orderId: order.id,
    orderNumber: order.orderNumber,
    queueNumber: order.queueNumber,
    order: hydrateOrder(order),
  });
  res.json({ order: hydrateOrder(order) });
});

app.patch('/api/orders/:id/status', requireAuth(['waiter', 'kitchen', 'admin']), (req: AuthedRequest, res) => {
  const schema = z.object({
    status: z.enum([
      'awaiting_payment',
      'paid',
      'pending',
      'processing',
      'ready',
      'delivering',
      'completed',
      'cancelled',
      'refunded',
    ]),
    note: z.string().max(250).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Status tidak valid.' });
    return;
  }

  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }

  const user = req.authUser!;
  const nextStatus = parsed.data.status;
  const currentStatus = order.orderStatus;

  if (nextStatus === currentStatus) {
    res.json({ order: hydrateOrder(order) });
    return;
  }

  // Enforce backend status transition rules
  if (!ALLOWED_ORDER_TRANSITIONS[currentStatus].includes(nextStatus)) {
    res.status(422).json({
      message: `Transisi status dari "${currentStatus}" ke "${nextStatus}" tidak diizinkan.`,
    });
    return;
  }

  // Role-level authorization check per action
  if (user.role === 'kitchen' && !['processing', 'ready'].includes(nextStatus)) {
    res.status(403).json({ message: 'Staf dapur hanya dapat mengubah status ke Diproses atau Siap.' });
    return;
  }

  const nowIso = new Date().toISOString();
  order.orderStatus = nextStatus;
  order.updatedAt = nowIso;

  if (nextStatus === 'ready') {
    order.calledAt = nowIso;
  }
  if (nextStatus === 'delivering' && !order.assignedWaiterId && user.role === 'waiter') {
    order.assignedWaiterId = user.id;
    order.assignedWaiterName = user.name;
  }
  if (nextStatus === 'refunded') {
    order.paymentStatus = 'refunded';
    const payment = db.payments.find((p) => p.orderId === order.id);
    if (payment) {
      payment.status = 'refunded';
      payment.updatedAt = nowIso;
    }
  }

  // Free table when dine-in order completes or cancels (if no other active order occupies it)
  if ((nextStatus === 'completed' || nextStatus === 'cancelled') && order.tableId) {
    const otherActive = db.orders.some(
      (o) =>
        o.id !== order.id &&
        o.tableId === order.tableId &&
        ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus)
    );
    if (!otherActive) {
      const tbl = db.tables.find((t) => t.id === order.tableId);
      if (tbl) {
        tbl.status = 'available';
        tbl.updatedAt = nowIso;
      }
    }
  }

  order.statusHistory.push({
    id: `hist-${crypto.randomBytes(4).toString('hex')}`,
    orderId: order.id,
    fromStatus: currentStatus,
    toStatus: nextStatus,
    changedByName: user.name,
    changedByRole: user.role,
    note: parsed.data.note || `Status diubah menjadi ${nextStatus}`,
    createdAt: nowIso,
  });

  const eventMap: Partial<Record<OrderStatus, RealtimeEventMessage['event']>> = {
    processing: 'OrderProcessing',
    ready: 'OrderReady',
    delivering: 'OrderDelivering',
    completed: 'OrderCompleted',
    cancelled: 'OrderCancelled',
  };

  persistAndEmit(eventMap[nextStatus] || 'OrderProcessing', {
    orderId: order.id,
    orderNumber: order.orderNumber,
    queueNumber: order.queueNumber,
    order: hydrateOrder(order),
  });
  if (order.tableId) {
    broadcastEvent('TableUpdated', { tableId: order.tableId });
  }

  res.json({ order: hydrateOrder(order) });
});

// -----------------------------------------------------------------------------
// BACKOFFICE / ADMIN ENDPOINTS
// -----------------------------------------------------------------------------
function computeSummary(days = 7): DashboardSummary {
  const cutoff = Date.now() - days * 86_400_000;
  const scopedOrders = db.orders.filter((o) => new Date(o.createdAt).getTime() >= cutoff);
  const paidOrders = scopedOrders.filter(
    (o) => o.paymentStatus === 'paid' && o.orderStatus !== 'cancelled' && o.orderStatus !== 'refunded'
  );
  const totalRevenue = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const activeOrders = db.orders.filter((o) =>
    ['pending', 'processing', 'ready', 'delivering'].includes(o.orderStatus)
  ).length;
  const completedOrders = scopedOrders.filter((o) => o.orderStatus === 'completed').length;
  const cancelledOrders = scopedOrders.filter((o) => o.orderStatus === 'cancelled').length;
  const qrOrderCount = paidOrders.filter((o) => o.source === 'qr').length;
  const cashierOrderCount = paidOrders.filter((o) => o.source === 'cashier').length;

  const dayMap = new Map<string, { label: string; revenue: number; orders: number }>();
  for (let i = days - 1; i >= 0; i -= 1) {
    const dt = new Date(Date.now() - i * 86_400_000);
    const key = dt.toISOString().slice(0, 10);
    const label = dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    dayMap.set(key, { label, revenue: 0, orders: 0 });
  }
  for (const order of paidOrders) {
    const key = order.createdAt.slice(0, 10);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.revenue += order.totalAmount;
      bucket.orders += 1;
    }
  }

  const productAgg = new Map<string, { productName: string; quantitySold: number; revenue: number }>();
  for (const order of paidOrders) {
    for (const item of order.items) {
      const existing = productAgg.get(item.productId) || {
        productName: item.productName,
        quantitySold: 0,
        revenue: 0,
      };
      existing.quantitySold += item.quantity;
      existing.revenue += item.subtotal;
      productAgg.set(item.productId, existing);
    }
  }

  const topProducts = Array.from(productAgg.entries())
    .map(([productId, data]) => ({ productId, ...data }))
    .sort((a, b) => b.quantitySold - a.quantitySold)
    .slice(0, 8);

  return {
    totalTransactions: paidOrders.length,
    totalRevenue,
    totalOrders: scopedOrders.filter((o) => o.orderStatus !== 'awaiting_payment').length,
    activeOrders,
    completedOrders,
    cancelledOrders,
    qrOrderCount,
    cashierOrderCount,
    averageOrderValue: paidOrders.length > 0 ? Math.round(totalRevenue / paidOrders.length) : 0,
    revenueByDay: Array.from(dayMap.entries()).map(([date, val]) => ({ date, ...val })),
    topProducts,
    recentOrders: [...db.orders]
      .filter((o) => o.orderStatus !== 'awaiting_payment')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6)
      .map(hydrateOrder),
  };
}

app.get('/api/admin/dashboard', requireAuth(['admin']), (_req, res) => {
  res.json(computeSummary(7));
});

app.get('/api/admin/reports', requireAuth(['admin']), (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
  res.json(computeSummary(days));
});

app.get('/api/admin/transactions', requireAuth(['admin']), (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const dateFrom = typeof req.query.from === 'string' ? req.query.from : '';
  const dateTo = typeof req.query.to === 'string' ? req.query.to : '';

  let list = db.payments.map((payment) => {
    const order = db.orders.find((o) => o.id === payment.orderId) || null;
    const webhooks = db.paymentWebhooks.filter((w) => w.paymentId === payment.id);
    return { payment, order, webhooks };
  });

  if (status) list = list.filter((row) => row.payment.status === status);
  if (dateFrom) list = list.filter((row) => row.payment.createdAt.slice(0, 10) >= dateFrom);
  if (dateTo) list = list.filter((row) => row.payment.createdAt.slice(0, 10) <= dateTo);

  list.sort((a, b) => new Date(b.payment.createdAt).getTime() - new Date(a.payment.createdAt).getTime());
  res.json({ transactions: list });
});

app.get('/api/admin/roles', requireAuth(['admin']), (_req, res) => {
  res.json({ roles: db.roles });
});

// Admin Users CRUD
app.get('/api/admin/users', requireAuth(['admin']), (_req, res) => {
  res.json({ users: db.users.map(sanitizeUser), roles: db.roles });
});

app.post('/api/admin/users', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2),
    email: z.string().email(),
    password: z.string().min(6),
    role: z.enum(['admin', 'waiter', 'kitchen']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: parsed.error.issues[0]?.message || 'Data pengguna tidak valid.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(422).json({ message: 'Email sudah digunakan oleh akun lain.' });
    return;
  }
  const newUser: StoredUser = {
    id: `usr-${crypto.randomBytes(5).toString('hex')}`,
    name: parsed.data.name,
    email,
    role: parsed.data.role,
    isActive: true,
    passwordHash: hashPassword(parsed.data.password),
    createdAt: new Date().toISOString(),
  };
  db.users.push(newUser);
  saveDatabase(db);
  res.status(201).json({ user: sanitizeUser(newUser) });
});

app.patch('/api/admin/users/:id', requireAuth(['admin']), (req: AuthedRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).optional(),
    role: z.enum(['admin', 'waiter', 'kitchen']).optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(6).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Perubahan akun tidak valid.' });
    return;
  }
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (user.id === req.authUser!.id && parsed.data.isActive === false) {
    res.status(422).json({ message: 'Tidak dapat menonaktifkan akun yang sedang digunakan.' });
    return;
  }
  if (parsed.data.name) user.name = parsed.data.name;
  if (parsed.data.role) user.role = parsed.data.role;
  if (typeof parsed.data.isActive === 'boolean') {
    user.isActive = parsed.data.isActive;
    if (!user.isActive) {
      db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    }
  }
  if (parsed.data.password) user.passwordHash = hashPassword(parsed.data.password);
  saveDatabase(db);
  res.json({ user: sanitizeUser(user) });
});

// Admin Categories CRUD
app.get('/api/admin/categories', requireAuth(['admin']), (_req, res) => {
  res.json({ categories: [...db.categories].sort((a, b) => a.sortOrder - b.sortOrder) });
});

app.post('/api/admin/categories', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2),
    description: z.string().max(250).optional(),
    sortOrder: z.number().int().min(1).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Nama kategori minimal 2 karakter.' });
    return;
  }
  const cat = {
    id: `cat-${crypto.randomBytes(4).toString('hex')}`,
    name: parsed.data.name,
    slug: parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    description: parsed.data.description || '',
    sortOrder: parsed.data.sortOrder ?? db.categories.length + 1,
    isActive: parsed.data.isActive ?? true,
  };
  db.categories.push(cat);
  persistAndEmit('MenuUpdated', { message: `Kategori ${cat.name} ditambahkan.` });
  res.status(201).json({ category: cat });
});

app.patch('/api/admin/categories/:id', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).optional(),
    description: z.string().max(250).optional(),
    sortOrder: z.number().int().min(1).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Perubahan kategori tidak valid.' });
    return;
  }
  const cat = db.categories.find((c) => c.id === req.params.id);
  if (!cat) {
    res.status(404).json({ message: 'Kategori tidak ditemukan.' });
    return;
  }
  if (parsed.data.name) {
    cat.name = parsed.data.name;
    cat.slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  if (parsed.data.description !== undefined) cat.description = parsed.data.description;
  if (parsed.data.sortOrder !== undefined) cat.sortOrder = parsed.data.sortOrder;
  if (parsed.data.isActive !== undefined) cat.isActive = parsed.data.isActive;
  persistAndEmit('MenuUpdated', { message: `Kategori ${cat.name} diperbarui.` });
  res.json({ category: cat });
});

app.delete('/api/admin/categories/:id', requireAuth(['admin']), (req, res) => {
  const used = db.products.some((p) => p.categoryId === req.params.id);
  if (used) {
    res.status(422).json({ message: 'Kategori masih memiliki produk. Pindahkan atau hapus produk terlebih dahulu.' });
    return;
  }
  db.categories = db.categories.filter((c) => c.id !== req.params.id);
  persistAndEmit('MenuUpdated', { message: 'Kategori dihapus.' });
  res.json({ ok: true });
});

// Admin Products CRUD
app.post('/api/admin/products', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    categoryId: z.string().min(1),
    name: z.string().trim().min(2),
    description: z.string().max(400).optional(),
    price: z.number().min(1000),
    imageUrl: z.string().nullable().optional(),
    imageAccent: z.string().optional(),
    stock: z.number().int().min(0).nullable().optional(),
    isAvailable: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    prepMinutes: z.number().int().min(1).max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Data produk tidak lengkap atau harga tidak valid.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const product = {
    id: `prod-${crypto.randomBytes(4).toString('hex')}`,
    categoryId: parsed.data.categoryId,
    name: parsed.data.name,
    slug: parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    description: parsed.data.description || '',
    price: Math.round(parsed.data.price),
    imageUrl: parsed.data.imageUrl || null,
    imageAccent: parsed.data.imageAccent || '#3D5A45',
    stock: parsed.data.stock === undefined ? null : parsed.data.stock,
    isAvailable: parsed.data.isAvailable ?? true,
    isFeatured: parsed.data.isFeatured ?? false,
    prepMinutes: parsed.data.prepMinutes ?? 10,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.products.unshift(product);
  persistAndEmit('MenuUpdated', { message: `Produk ${product.name} ditambahkan.` });
  res.status(201).json({ product });
});

app.patch('/api/admin/products/:id', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    categoryId: z.string().min(1).optional(),
    name: z.string().trim().min(2).optional(),
    description: z.string().max(400).optional(),
    price: z.number().min(1000).optional(),
    imageUrl: z.string().nullable().optional(),
    imageAccent: z.string().optional(),
    stock: z.number().int().min(0).nullable().optional(),
    isAvailable: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    prepMinutes: z.number().int().min(1).max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Perubahan produk tidak valid.' });
    return;
  }
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ message: 'Produk tidak ditemukan.' });
    return;
  }
  Object.assign(product, parsed.data, { updatedAt: new Date().toISOString() });
  if (parsed.data.price !== undefined) product.price = Math.round(parsed.data.price);
  if (parsed.data.name) {
    product.slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  persistAndEmit('MenuUpdated', { message: `Produk ${product.name} diperbarui.` });
  res.json({ product });
});

app.delete('/api/admin/products/:id', requireAuth(['admin']), (req, res) => {
  db.products = db.products.filter((p) => p.id !== req.params.id);
  persistAndEmit('MenuUpdated', { message: 'Produk dihapus.' });
  res.json({ ok: true });
});

// Admin Tables & QR CRUD
app.post('/api/admin/tables', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    number: z.string().trim().min(1).max(12),
    name: z.string().trim().min(1).max(50).optional(),
    zone: z.string().trim().min(1).max(50).optional(),
    capacity: z.number().int().min(1).max(30),
    status: z.enum(['available', 'occupied', 'reserved', 'inactive']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Data meja tidak valid.' });
    return;
  }
  if (db.tables.some((t) => t.number.toUpperCase() === parsed.data.number.toUpperCase())) {
    res.status(422).json({ message: 'Nomor meja sudah terdaftar.' });
    return;
  }
  const table = {
    id: `tbl-${crypto.randomBytes(4).toString('hex')}`,
    number: parsed.data.number.toUpperCase(),
    name: parsed.data.name || `Meja ${parsed.data.number.toUpperCase()}`,
    zone: parsed.data.zone || 'Indoor Utama',
    capacity: parsed.data.capacity,
    status: parsed.data.status || 'available',
    qrToken: generateQrToken(parsed.data.number),
    updatedAt: new Date().toISOString(),
  };
  db.tables.push(table);
  persistAndEmit('TableUpdated', { tableId: table.id });
  res.status(201).json({ table });
});

app.patch('/api/admin/tables/:id', requireAuth(['admin']), (req, res) => {
  const schema = z.object({
    number: z.string().trim().min(1).max(12).optional(),
    name: z.string().trim().min(1).max(50).optional(),
    zone: z.string().trim().min(1).max(50).optional(),
    capacity: z.number().int().min(1).max(30).optional(),
    status: z.enum(['available', 'occupied', 'reserved', 'inactive']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Perubahan meja tidak valid.' });
    return;
  }
  const table = db.tables.find((t) => t.id === req.params.id);
  if (!table) {
    res.status(404).json({ message: 'Meja tidak ditemukan.' });
    return;
  }
  Object.assign(table, parsed.data, { updatedAt: new Date().toISOString() });
  persistAndEmit('TableUpdated', { tableId: table.id });
  res.json({ table });
});

app.post('/api/admin/tables/:id/regenerate-qr', requireAuth(['admin']), (req, res) => {
  const table = db.tables.find((t) => t.id === req.params.id);
  if (!table) {
    res.status(404).json({ message: 'Meja tidak ditemukan.' });
    return;
  }
  table.qrToken = generateQrToken(table.number);
  table.updatedAt = new Date().toISOString();
  persistAndEmit('TableUpdated', { tableId: table.id });
  res.json({ table });
});

app.delete('/api/admin/tables/:id', requireAuth(['admin']), (req, res) => {
  const table = db.tables.find((t) => t.id === req.params.id);
  if (!table) {
    res.status(404).json({ message: 'Meja tidak ditemukan.' });
    return;
  }
  db.tables = db.tables.filter((t) => t.id !== req.params.id);
  persistAndEmit('TableUpdated', { tableId: table.id });
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// VITE DEV MIDDLEWARE / STATIC PRODUCTION SERVE
// -----------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

async function startServer(): Promise<void> {
  const rootDir = path.resolve(__dirname, '..');
  const distDir = path.resolve(rootDir, 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const rootViteConfig = path.join(rootDir, 'vite.config.ts');
  const hasFrontendWorkspace = fs.existsSync(path.join(rootDir, 'frontend', 'index.html'));
  const apiOnlyMode =
    String(process.env.API_ONLY || '').toLowerCase() === 'true' ||
    (!fs.existsSync(indexHtml) && !hasFrontendWorkspace);
  const useStaticProd =
    !apiOnlyMode &&
    (isProduction || (Boolean(process.env.K_SERVICE) && fs.existsSync(indexHtml)));

  if (apiOnlyMode) {
    app.get('/', (_req, res) => {
      res.status(200).json({
        service: 'Kala Rasa Backend API',
        status: 'ok',
        wsPath: '/ws',
        health: '/api/health',
      });
    });
  } else if (!useStaticProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: fs.existsSync(rootViteConfig) ? rootViteConfig : undefined,
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).json({ message: 'Frontend build belum tersedia.' });
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Kala Rasa server (${apiOnlyMode ? 'API-only' : useStaticProd ? 'static' : 'dev'}) listening on http://localhost:${PORT}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
