import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import type {
  DashboardSummary,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  RealtimeEventMessage,
  UserRole,
} from './src/types/domain.ts';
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
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const db = loadDatabase();

const app = express();
app.use(express.json({ limit: '5mb' }));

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
// ORDER CREATION & PAYMENT WEBHOOK (AUTHORITATIVE PRICING + IDEMPOTENCY)
// -----------------------------------------------------------------------------
const createOrderSchema = z.object({
  source: z.enum(['qr', 'cashier']),
  orderType: z.enum(['dine_in', 'takeaway']),
  tableToken: z.string().nullable().optional(),
  tableId: z.string().nullable().optional(),
  customerName: z.string().trim().min(1, 'Nama pemesan wajib diisi').max(80).optional(),
  notes: z.string().max(300).optional(),
  paymentMethod: z.enum(['qris', 'ewallet', 'cash', 'card']),
  idempotencyKey: z.string().optional(),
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

app.post('/api/orders', (req, res) => {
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

  // QR orders with digital payment wait for validated webhook before becoming active in kitchen
  const needsWebhook = input.source === 'qr' && (input.paymentMethod === 'qris' || input.paymentMethod === 'ewallet');
  const queueNumber = needsWebhook ? '-' : nextQueueNumber();
  const initialOrderStatus: OrderStatus = needsWebhook ? 'awaiting_payment' : 'pending';
  const initialPaymentStatus: Payment['status'] = needsWebhook ? 'pending' : 'paid';

  // Decrement stock immediately for confirmed cashier orders
  if (!needsWebhook) {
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
    amount: totalAmount,
    status: initialPaymentStatus,
    qrisReference: needsWebhook ? `QRIS-${invoiceNumber}` : null,
    qrisPayload: needsWebhook
      ? `00020101021226620014ID.KALARASA.WWW01189360050300000898745408${totalAmount}5802ID`
      : null,
    expiresAt: needsWebhook ? new Date(Date.now() + 10 * 60_000).toISOString() : null,
    paidAt: needsWebhook ? null : nowIso,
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
        note: needsWebhook
          ? 'Menunggu validasi pembayaran melalui webhook payment gateway'
          : 'Pesanan lunas & langsung diteruskan ke antrean dapur',
        createdAt: nowIso,
      },
    ],
  };

  if (resolvedTable && !needsWebhook) {
    resolvedTable.status = 'occupied';
    resolvedTable.updatedAt = nowIso;
  }

  db.payments.unshift(payment);
  db.orders.unshift(order);

  if (needsWebhook) {
    saveDatabase(db);
    broadcastEvent('OrderCreated', { orderId: order.id, orderNumber: order.orderNumber, order });
  } else {
    persistAndEmit('OrderSentToKitchen', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      queueNumber: order.queueNumber,
      order,
    });
    if (resolvedTable) {
      broadcastEvent('TableUpdated', { tableId: resolvedTable.id });
    }
  }

  res.status(201).json({ order, payment });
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

// Core webhook processor with HMAC signature check & idempotency
function processPaymentWebhook(input: {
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

  // Idempotency guard: ignore duplicate webhook delivery
  const duplicate = db.paymentWebhooks.find(
    (w) => w.idempotencyKey === input.idempotencyKey && w.paymentId === payment.id
  );
  if (duplicate) {
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey: input.idempotencyKey,
      eventType: `payment.${input.status}`,
      signatureValid,
      payloadSummary: `Duplikat diabaikan untuk ${payment.invoiceNumber}`,
      duplicateIgnored: true,
      processedAt: new Date().toISOString(),
    });
    saveDatabase(db);
    const existingOrder = db.orders.find((o) => o.id === payment.orderId);
    return {
      statusCode: 200,
      body: {
        message: 'Webhook duplikat terdeteksi dan diabaikan (idempotent).',
        duplicateIgnored: true,
        order: existingOrder ? hydrateOrder(existingOrder) : null,
      },
    };
  }

  if (!signatureValid) {
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey: input.idempotencyKey,
      eventType: `payment.${input.status}`,
      signatureValid: false,
      payloadSummary: `Signature tidak valid untuk ${payment.invoiceNumber}`,
      duplicateIgnored: false,
      processedAt: new Date().toISOString(),
    });
    saveDatabase(db);
    return { statusCode: 401, body: { message: 'Signature webhook tidak valid.' } };
  }

  if (payment.amount !== input.amount) {
    return {
      statusCode: 422,
      body: { message: 'Nominal pembayaran tidak cocok dengan tagihan server.' },
    };
  }

  const order = db.orders.find((o) => o.id === payment.orderId);
  if (!order) {
    return { statusCode: 404, body: { message: 'Order terkait tidak ditemukan.' } };
  }

  const nowIso = new Date().toISOString();
  payment.status = input.status;
  payment.updatedAt = nowIso;
  order.paymentStatus = input.status;
  order.updatedAt = nowIso;

  if (input.status === 'paid') {
    payment.paidAt = nowIso;
    if (order.orderStatus === 'awaiting_payment') {
      const prev = order.orderStatus;
      order.queueNumber = nextQueueNumber();
      order.orderStatus = 'pending';

      // Deduct stock upon validated settlement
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
        changedByName: 'Payment Gateway Webhook',
        changedByRole: 'system',
        note: `Pembayaran ${payment.invoiceNumber} tervalidasi. Nomor antrean ${order.queueNumber} diterbitkan.`,
        createdAt: nowIso,
      });
    }

    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey: input.idempotencyKey,
      eventType: 'payment.settled',
      signatureValid: true,
      payloadSummary: `${payment.method.toUpperCase()} ${payment.invoiceNumber} lunas Rp ${payment.amount.toLocaleString('id-ID')}`,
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
  } else {
    db.paymentWebhooks.unshift({
      id: `wh-${crypto.randomBytes(5).toString('hex')}`,
      paymentId: payment.id,
      idempotencyKey: input.idempotencyKey,
      eventType: `payment.${input.status}`,
      signatureValid: true,
      payloadSummary: `${payment.invoiceNumber} berstatus ${input.status}`,
      duplicateIgnored: false,
      processedAt: nowIso,
    });
    saveDatabase(db);
  }

  return {
    statusCode: 200,
    body: {
      message: input.status === 'paid' ? 'Pembayaran berhasil divalidasi.' : `Status pembayaran: ${input.status}.`,
      duplicateIgnored: false,
      order: hydrateOrder(order),
      payment,
    },
  };
}

// External payment gateway webhook endpoint (signed + idempotent)
app.post('/api/webhooks/payment', (req, res) => {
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
  const result = processPaymentWebhook(parsed.data);
  res.status(result.statusCode).json(result.body);
});

// Sandbox gateway callback helper so UI can trigger a real signed server-to-server webhook
app.post('/api/payments/:id/simulate-webhook', (req, res) => {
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
    parsed.data.idempotencyKey || `idem-${payment.invoiceNumber}-${parsed.data.status}`;
  const signature = signWebhookPayload({
    idempotencyKey,
    paymentId: payment.id,
    status: parsed.data.status,
    amount: payment.amount,
  });
  const result = processPaymentWebhook({
    idempotencyKey,
    paymentId: payment.id,
    status: parsed.data.status,
    amount: payment.amount,
    signature,
  });
  res.status(result.statusCode).json(result.body);
});

// Retry payment generation if failed/expired
app.post('/api/orders/:id/retry-payment', (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  if (order.orderStatus !== 'awaiting_payment') {
    res.status(422).json({ message: 'Pesanan ini tidak lagi menunggu pembayaran.' });
    return;
  }
  const payment = db.payments.find((p) => p.orderId === order.id);
  if (!payment) {
    res.status(404).json({ message: 'Transaksi pembayaran tidak ditemukan.' });
    return;
  }
  const nowIso = new Date().toISOString();
  payment.status = 'pending';
  payment.expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  payment.updatedAt = nowIso;
  order.paymentStatus = 'pending';
  order.updatedAt = nowIso;
  saveDatabase(db);
  res.json({ order: hydrateOrder(order), payment });
});

app.post('/api/orders/:id/cancel-payment', (req, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    return;
  }
  if (order.orderStatus !== 'awaiting_payment') {
    res.status(422).json({ message: 'Hanya pesanan belum dibayar yang dapat dibatalkan pelanggan.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const prev = order.orderStatus;
  order.orderStatus = 'cancelled';
  order.paymentStatus = 'expired';
  order.updatedAt = nowIso;
  const payment = db.payments.find((p) => p.orderId === order.id);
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
  res.json({ order: hydrateOrder(order) });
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
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const useStaticProd = isProduction || (Boolean(process.env.K_SERVICE) && fs.existsSync(indexHtml));

  if (!useStaticProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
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
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kala Rasa server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
