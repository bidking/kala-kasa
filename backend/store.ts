import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  Category,
  Order,
  OrderStatus,
  Payment,
  PaymentWebhookLog,
  Product,
  RestaurantTable,
  RoleDefinition,
  User,
  UserRole,
} from './types/domain.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
}

export interface IdempotencyRecord {
  key: string;
  orderId: string;
  paymentId: string;
  createdAt: string;
}

export interface DatabaseState {
  roles: RoleDefinition[];
  users: StoredUser[];
  sessions: SessionRecord[];
  categories: Category[];
  products: Product[];
  tables: RestaurantTable[];
  orders: Order[];
  payments: Payment[];
  paymentWebhooks: PaymentWebhookLog[];
  idempotencyKeys?: IdempotencyRecord[];
  sequence: {
    queue: number;
    order: number;
    invoice: number;
  };
  lastResetDate: string;
}

const __storeDir = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__storeDir, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

export const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || 'kalarasa-webhook-dev-secret';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function generateQrToken(tableNumber: string): string {
  const rand = crypto.randomBytes(5).toString('hex').toUpperCase();
  const slug = tableNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return `KR-${slug}-${rand}`;
}

export function signWebhookPayload(payload: {
  idempotencyKey: string;
  paymentId: string;
  status: string;
  amount: number;
}): string {
  const body = `${payload.idempotencyKey}|${payload.paymentId}|${payload.status}|${payload.amount}`;
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
}

export function verifyWebhookSignature(
  payload: { idempotencyKey: string; paymentId: string; status: string; amount: number },
  signature: string
): boolean {
  const expected = signWebhookPayload(payload);
  try {
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(signature, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ['paid', 'pending', 'cancelled'],
  paid: ['pending', 'processing', 'cancelled', 'refunded'],
  pending: ['processing', 'cancelled', 'refunded'],
  processing: ['ready', 'cancelled'],
  ready: ['delivering', 'completed'],
  delivering: ['completed'],
  completed: ['refunded'],
  cancelled: [],
  refunded: [],
};

export function createSeedState(): DatabaseState {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();
  const daysAgo = (d: number, hour = 12, minute = 0) => {
    const dt = new Date(now - d * 86_400_000);
    dt.setHours(hour, minute, 0, 0);
    return dt.toISOString();
  };

  const roles: RoleDefinition[] = [
    {
      key: 'admin',
      name: 'Administrator',
      description: 'Akses penuh ke Backoffice, menu, meja, pengguna, transaksi, laporan, dan modul operasional.',
      permissions: [
        'dashboard.view',
        'menu.manage',
        'categories.manage',
        'tables.manage',
        'users.manage',
        'transactions.view',
        'reports.export',
        'orders.manage',
        'kitchen.manage',
      ],
    },
    {
      key: 'waiter',
      name: 'Pelayan / Kasir',
      description: 'Mengelola pesanan masuk QR, input pesanan walk-in POS, antar makanan, dan konfirmasi selesai.',
      permissions: [
        'orders.view',
        'orders.create_pos',
        'orders.assign',
        'orders.deliver',
        'orders.complete',
        'tables.view',
      ],
    },
    {
      key: 'kitchen',
      name: 'Staf Dapur',
      description: 'Menerima tiket KDS realtime, memulai persiapan, dan menandai pesanan siap disajikan.',
      permissions: ['kitchen.view', 'kitchen.process', 'kitchen.ready'],
    },
  ];

  const users: StoredUser[] = [
    {
      id: 'usr-admin',
      name: 'Raka Pratama',
      email: 'admin@kalarasa.id',
      role: 'admin',
      isActive: true,
      passwordHash: hashPassword('admin123'),
      createdAt: daysAgo(90),
    },
    {
      id: 'usr-waiter-1',
      name: 'Nadia Kusuma',
      email: 'waiter@kalarasa.id',
      role: 'waiter',
      isActive: true,
      passwordHash: hashPassword('waiter123'),
      createdAt: daysAgo(60),
    },
    {
      id: 'usr-waiter-2',
      name: 'Bima Saputra',
      email: 'bima@kalarasa.id',
      role: 'waiter',
      isActive: true,
      passwordHash: hashPassword('waiter123'),
      createdAt: daysAgo(45),
    },
    {
      id: 'usr-kitchen-1',
      name: 'Chef Dimas Wijaya',
      email: 'kitchen@kalarasa.id',
      role: 'kitchen',
      isActive: true,
      passwordHash: hashPassword('kitchen123'),
      createdAt: daysAgo(80),
    },
  ];

  const categories: Category[] = [
    {
      id: 'cat-main',
      name: 'Hidangan Utama',
      slug: 'hidangan-utama',
      description: 'Nasi, mie, dan hidangan khas Nusantara hangat dari dapur utama.',
      sortOrder: 1,
      isActive: true,
    },
    {
      id: 'cat-snack',
      name: 'Camilan & Pembuka',
      slug: 'camilan-pembuka',
      description: 'Sajian ringan untuk berbagi di meja bersama teman dan keluarga.',
      sortOrder: 2,
      isActive: true,
    },
    {
      id: 'cat-coffee',
      name: 'Kopi & Espresso',
      slug: 'kopi-espresso',
      description: 'Seduhan biji kopi pilihan dengan gula aren organik dan susu segar.',
      sortOrder: 3,
      isActive: true,
    },
    {
      id: 'cat-noncoffee',
      name: 'Minuman Segar',
      slug: 'minuman-segar',
      description: 'Teh rempah, jus dingin, dan racikan botanikal pelepas dahaga.',
      sortOrder: 4,
      isActive: true,
    },
    {
      id: 'cat-dessert',
      name: 'Pencuci Mulut',
      slug: 'pencuci-mulut',
      description: 'Penutup manis tradisional dengan sentuhan modern.',
      sortOrder: 5,
      isActive: true,
    },
  ];

  const products: Product[] = [
    {
      id: 'prod-1',
      categoryId: 'cat-main',
      name: 'Nasi Goreng Kampung Kala',
      slug: 'nasi-goreng-kampung-kala',
      description: 'Nasi goreng bumbu terasi rumahan dengan telur mata sapi, dua tusuk sate ayam arang, acar mentimun, dan kerupuk udang.',
      price: 54000,
      imageUrl: '/src/assets/images/dish_nasi_goreng_1798596026780.jpg',
      imageAccent: '#3D5A45',
      stock: 40,
      isAvailable: true,
      isFeatured: true,
      prepMinutes: 12,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(2),
    },
    {
      id: 'prod-2',
      categoryId: 'cat-main',
      name: 'Rendang Daging Melati',
      slug: 'rendang-daging-melati',
      description: 'Daging sapi pilihan dimasak perlahan 6 jam dengan santan rempah Minang, disajikan bersama nasi pandan, sambal ijo, dan tempe orek.',
      price: 78000,
      imageUrl: '/src/assets/images/dish_rendang_bowl_1798596029830.jpg',
      imageAccent: '#5C3A28',
      stock: 22,
      isAvailable: true,
      isFeatured: true,
      prepMinutes: 10,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(1),
    },
    {
      id: 'prod-3',
      categoryId: 'cat-main',
      name: 'Mie Goreng Tek-Tek Jawa',
      slug: 'mie-goreng-tek-tek-jawa',
      description: 'Mie kuning kenyal tumis bumbu kemiri ebi dengan telur setengah matang, pakcoy panggang, tahu goreng renyah, dan jeruk nipis.',
      price: 48000,
      imageUrl: '/src/assets/images/dish_mie_tektek_1798596030346.jpg',
      imageAccent: '#70582E',
      stock: 30,
      isAvailable: true,
      isFeatured: true,
      prepMinutes: 11,
      createdAt: daysAgo(55),
      updatedAt: daysAgo(1),
    },
    {
      id: 'prod-4',
      categoryId: 'cat-main',
      name: 'Ayam Bakar Taliwang',
      slug: 'ayam-bakar-taliwang',
      description: 'Setengah ekor ayam kampung bakar bumbu cabai merah dan kencur, pelengkap plecing kangkung serta nasi hangat.',
      price: 68000,
      imageUrl: null,
      imageAccent: '#6B3E26',
      stock: 16,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 16,
      createdAt: daysAgo(50),
      updatedAt: daysAgo(2),
    },
    {
      id: 'prod-5',
      categoryId: 'cat-main',
      name: 'Soto Betawi Santan Ringan',
      slug: 'soto-betawi-santan-ringan',
      description: 'Kuah kaldu sapi aromatik dengan perpaduan santan dan susu segar, potongan sandung lamur, tomat, emping, dan sambal rawit.',
      price: 62000,
      imageUrl: null,
      imageAccent: '#7B6340',
      stock: 0,
      isAvailable: false,
      isFeatured: false,
      prepMinutes: 10,
      createdAt: daysAgo(45),
      updatedAt: daysAgo(0),
    },
    {
      id: 'prod-6',
      categoryId: 'cat-snack',
      name: 'Tahu Gejrot Cirebon',
      slug: 'tahu-gejrot-cirebon',
      description: 'Tahu sumedang garing disiram kuah asam manis gula merah, bawang merah, dan cabai rawit ulek kasar.',
      price: 28000,
      imageUrl: null,
      imageAccent: '#5C4D3C',
      stock: null,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 6,
      createdAt: daysAgo(40),
      updatedAt: daysAgo(3),
    },
    {
      id: 'prod-7',
      categoryId: 'cat-snack',
      name: 'Lumpia Semarang Rebung',
      slug: 'lumpia-semarang-rebung',
      description: 'Tiga potong lumpia kulit tipis isi rebung manis, ayam suwir, dan telur orak-arik dengan saus kental bawang putih.',
      price: 34000,
      imageUrl: null,
      imageAccent: '#664B2C',
      stock: 25,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 8,
      createdAt: daysAgo(40),
      updatedAt: daysAgo(3),
    },
    {
      id: 'prod-8',
      categoryId: 'cat-coffee',
      name: 'Es Kopi Susu Gula Aren',
      slug: 'es-kopi-susu-gula-aren',
      description: 'Espresso house blend Arabika Gayo dan Flores berpadu susu segar creamy serta gula aren organik.',
      price: 32000,
      imageUrl: '/src/assets/images/dish_es_kopi_susu_1798596029116.jpg',
      imageAccent: '#4B3621',
      stock: null,
      isAvailable: true,
      isFeatured: true,
      prepMinutes: 4,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(1),
    },
    {
      id: 'prod-9',
      categoryId: 'cat-coffee',
      name: 'Kopi Tubruk Single Origin',
      slug: 'kopi-tubruk-single-origin',
      description: 'Seduhan hangat biji kopi Toraja giling medium dengan karakter cokelat hitam dan aroma rempah lembut.',
      price: 26000,
      imageUrl: null,
      imageAccent: '#332924',
      stock: null,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 4,
      createdAt: daysAgo(50),
      updatedAt: daysAgo(4),
    },
    {
      id: 'prod-10',
      categoryId: 'cat-noncoffee',
      name: 'Es Teh Serai Jeruk Nipis',
      slug: 'es-teh-serai-jeruk-nipis',
      description: 'Infusi teh hitam pilihan bersama serai segar memar, madu hutan, dan perasan jeruk nipis.',
      price: 24000,
      imageUrl: null,
      imageAccent: '#3C5944',
      stock: null,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 3,
      createdAt: daysAgo(48),
      updatedAt: daysAgo(4),
    },
    {
      id: 'prod-11',
      categoryId: 'cat-noncoffee',
      name: 'Wedang Uwuh Hangat',
      slug: 'wedang-uwuh-hangat',
      description: 'Minuman rempah tradisional Yogyakarta berisi jahe bakar, kayu secang, cengkeh, kapulaga, dan gula batu.',
      price: 28000,
      imageUrl: null,
      imageAccent: '#6E2D32',
      stock: 30,
      isAvailable: true,
      isFeatured: false,
      prepMinutes: 5,
      createdAt: daysAgo(48),
      updatedAt: daysAgo(4),
    },
    {
      id: 'prod-12',
      categoryId: 'cat-dessert',
      name: 'Pisang Goreng Karamel',
      slug: 'pisang-goreng-karamel',
      description: 'Pisang kepok goreng renyah berlapis saus gula aren hangat, taburan kelapa sangrai, dan gelato vanila.',
      price: 38000,
      imageUrl: '/src/assets/images/dish_pisang_goreng_1798596029725.jpg',
      imageAccent: '#7C5630',
      stock: 18,
      isAvailable: true,
      isFeatured: true,
      prepMinutes: 8,
      createdAt: daysAgo(52),
      updatedAt: daysAgo(1),
    },
  ];

  const tables: RestaurantTable[] = [
    { id: 'tbl-01', number: '01', name: 'Meja 01', zone: 'Indoor Utama', capacity: 2, status: 'occupied', qrToken: 'KR-01-A91F2C', updatedAt: minsAgo(25) },
    { id: 'tbl-02', number: '02', name: 'Meja 02', zone: 'Indoor Utama', capacity: 4, status: 'occupied', qrToken: 'KR-02-B73E4D', updatedAt: minsAgo(14) },
    { id: 'tbl-03', number: '03', name: 'Meja 03', zone: 'Indoor Utama', capacity: 4, status: 'available', qrToken: 'KR-03-C54A8E', updatedAt: daysAgo(1) },
    { id: 'tbl-04', number: '04', name: 'Meja 04', zone: 'Teras Taman', capacity: 4, status: 'occupied', qrToken: 'KR-04-D28B1F', updatedAt: minsAgo(9) },
    { id: 'tbl-05', number: '05', name: 'Meja 05', zone: 'Teras Taman', capacity: 6, status: 'available', qrToken: 'KR-05-E61C9A', updatedAt: daysAgo(1) },
    { id: 'tbl-06', number: '06', name: 'Meja 06', zone: 'Teras Taman', capacity: 2, status: 'reserved', qrToken: 'KR-06-F82D3B', updatedAt: minsAgo(40) },
    { id: 'tbl-07', number: '07', name: 'Meja 07', zone: 'Ruang Tengah', capacity: 4, status: 'occupied', qrToken: 'KR-07-G19E5C', updatedAt: minsAgo(4) },
    { id: 'tbl-08', number: '08', name: 'Meja 08', zone: 'Ruang Tengah', capacity: 8, status: 'available', qrToken: 'KR-08-H47F6D', updatedAt: daysAgo(2) },
  ];

  // Helper to build seeded orders cleanly
  const buildOrder = (opts: {
    id: string;
    orderNumber: string;
    queueNumber: string;
    invoiceNumber: string;
    source: 'qr' | 'cashier';
    orderType: 'dine_in' | 'takeaway';
    table: RestaurantTable | null;
    customerName: string;
    notes: string;
    orderStatus: OrderStatus;
    paymentStatus: Payment['status'];
    method: Payment['method'];
    waiter: StoredUser | null;
    createdAt: string;
    calledAt?: string | null;
    items: { product: Product; quantity: number; notes?: string }[];
  }): { order: Order; payment: Payment; webhook?: PaymentWebhookLog } => {
    const orderItems = opts.items.map((entry, idx) => ({
      id: `${opts.id}-item-${idx + 1}`,
      productId: entry.product.id,
      productName: entry.product.name,
      unitPrice: entry.product.price,
      quantity: entry.quantity,
      subtotal: entry.product.price * entry.quantity,
      notes: entry.notes || '',
    }));
    const subtotal = orderItems.reduce((sum, i) => sum + i.subtotal, 0);
    const serviceCharge = opts.orderType === 'dine_in' ? Math.round(subtotal * 0.05) : 0;
    const taxAmount = Math.round((subtotal + serviceCharge) * 0.1);
    const totalAmount = subtotal + serviceCharge + taxAmount;

    const payment: Payment = {
      id: `pay-${opts.id}`,
      orderId: opts.id,
      invoiceNumber: opts.invoiceNumber,
      method: opts.method,
      amount: totalAmount,
      status: opts.paymentStatus,
      qrisReference: opts.method === 'qris' ? `QRIS-${opts.invoiceNumber}` : null,
      qrisPayload: opts.method === 'qris' ? `00020101021226620014ID.KALARASA.WWW01189360050300000898745408${totalAmount}5802ID` : null,
      expiresAt: null,
      paidAt: opts.paymentStatus === 'paid' ? opts.createdAt : null,
      createdAt: opts.createdAt,
      updatedAt: opts.createdAt,
    };

    const statusHistory = [
      {
        id: `hist-${opts.id}-1`,
        orderId: opts.id,
        fromStatus: null,
        toStatus: opts.orderStatus,
        changedByName: opts.source === 'qr' ? 'Sistem Pembayaran QR' : (opts.waiter?.name || 'Kasir'),
        changedByRole: opts.source === 'qr' ? 'system' : 'waiter',
        note: opts.source === 'qr' ? 'Pesanan dibuat dari scan QR meja' : 'Pesanan walk-in dibuat dari POS kasir',
        createdAt: opts.createdAt,
      },
    ];

    const order: Order = {
      id: opts.id,
      orderNumber: opts.orderNumber,
      queueNumber: opts.queueNumber,
      source: opts.source,
      orderType: opts.orderType,
      tableId: opts.table?.id || null,
      tableNumber: opts.table?.number || null,
      tableToken: opts.table?.qrToken || null,
      customerName: opts.customerName,
      notes: opts.notes,
      orderStatus: opts.orderStatus,
      paymentStatus: opts.paymentStatus,
      subtotal,
      taxAmount,
      serviceCharge,
      totalAmount,
      assignedWaiterId: opts.waiter?.id || null,
      assignedWaiterName: opts.waiter?.name || null,
      calledAt: opts.calledAt || null,
      createdAt: opts.createdAt,
      updatedAt: opts.createdAt,
      items: orderItems,
      payment,
      statusHistory,
    };

    const webhook =
      opts.method === 'qris' && opts.paymentStatus === 'paid'
        ? {
            id: `wh-${opts.id}`,
            paymentId: payment.id,
            idempotencyKey: `idem-${opts.invoiceNumber}`,
            eventType: 'payment.settled',
            signatureValid: true,
            payloadSummary: `QRIS ${opts.invoiceNumber} lunas Rp ${totalAmount.toLocaleString('id-ID')}`,
            duplicateIgnored: false,
            processedAt: opts.createdAt,
          }
        : undefined;

    return { order, payment, webhook };
  };

  const seeded = [
    // Active kitchen & TV orders
    buildOrder({
      id: 'ord-101',
      orderNumber: 'ORD-20261229-0101',
      queueNumber: 'A012',
      invoiceNumber: 'INV-20261229-0101',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[0],
      customerName: 'Tamu Meja 01',
      notes: 'Pedas sedang untuk nasi goreng.',
      orderStatus: 'ready',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[1],
      createdAt: minsAgo(18),
      calledAt: minsAgo(1),
      items: [
        { product: products[0], quantity: 2, notes: 'Tanpa acar' },
        { product: products[7], quantity: 2, notes: 'Es sedikit' },
      ],
    }),
    buildOrder({
      id: 'ord-102',
      orderNumber: 'ORD-20261229-0102',
      queueNumber: 'A013',
      invoiceNumber: 'INV-20261229-0102',
      source: 'cashier',
      orderType: 'dine_in',
      table: tables[1],
      customerName: 'Siti Rahma',
      notes: 'Sambal dipisah.',
      orderStatus: 'processing',
      paymentStatus: 'paid',
      method: 'card',
      waiter: users[1],
      createdAt: minsAgo(13),
      items: [
        { product: products[1], quantity: 1 },
        { product: products[2], quantity: 1, notes: 'Telur matang' },
        { product: products[9], quantity: 2 },
      ],
    }),
    buildOrder({
      id: 'ord-103',
      orderNumber: 'ORD-20261229-0103',
      queueNumber: 'A014',
      invoiceNumber: 'INV-20261229-0103',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[3],
      customerName: 'Tamu Meja 04',
      notes: '',
      orderStatus: 'processing',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[2],
      createdAt: minsAgo(7),
      items: [
        { product: products[3], quantity: 1 },
        { product: products[6], quantity: 1 },
        { product: products[7], quantity: 1 },
      ],
    }),
    buildOrder({
      id: 'ord-104',
      orderNumber: 'ORD-20261229-0104',
      queueNumber: 'A015',
      invoiceNumber: 'INV-20261229-0104',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[6],
      customerName: 'Fajar Nugroho',
      notes: 'Tolong diantar bersamaan.',
      orderStatus: 'pending',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: null,
      createdAt: minsAgo(3),
      items: [
        { product: products[0], quantity: 1 },
        { product: products[11], quantity: 1 },
        { product: products[10], quantity: 1 },
      ],
    }),
    buildOrder({
      id: 'ord-105',
      orderNumber: 'ORD-20261229-0105',
      queueNumber: 'A016',
      invoiceNumber: 'INV-20261229-0105',
      source: 'cashier',
      orderType: 'takeaway',
      table: null,
      customerName: 'Dina Maharani',
      notes: 'Alat makan tidak perlu.',
      orderStatus: 'pending',
      paymentStatus: 'paid',
      method: 'cash',
      waiter: users[2],
      createdAt: minsAgo(1),
      items: [
        { product: products[7], quantity: 3 },
        { product: products[11], quantity: 1 },
      ],
    }),
    // Recent completed orders across the week for rich reports & dashboard chart
    buildOrder({
      id: 'ord-095',
      orderNumber: 'ORD-20261229-0095',
      queueNumber: 'A011',
      invoiceNumber: 'INV-20261229-0095',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[2],
      customerName: 'Andi Wijaya',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[1],
      createdAt: minsAgo(48),
      items: [
        { product: products[1], quantity: 2 },
        { product: products[7], quantity: 2 },
      ],
    }),
    buildOrder({
      id: 'ord-094',
      orderNumber: 'ORD-20261229-0094',
      queueNumber: 'A010',
      invoiceNumber: 'INV-20261229-0094',
      source: 'cashier',
      orderType: 'takeaway',
      table: null,
      customerName: 'Putri Lestari',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'cash',
      waiter: users[2],
      createdAt: minsAgo(85),
      items: [
        { product: products[2], quantity: 2 },
        { product: products[5], quantity: 1 },
        { product: products[9], quantity: 2 },
      ],
    }),
    buildOrder({
      id: 'ord-090',
      orderNumber: 'ORD-20261228-0090',
      queueNumber: 'A044',
      invoiceNumber: 'INV-20261228-0090',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[4],
      customerName: 'Hendra Gunawan',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[1],
      createdAt: daysAgo(1, 19, 15),
      items: [
        { product: products[0], quantity: 3 },
        { product: products[1], quantity: 2 },
        { product: products[11], quantity: 2 },
        { product: products[7], quantity: 3 },
      ],
    }),
    buildOrder({
      id: 'ord-089',
      orderNumber: 'ORD-20261227-0089',
      queueNumber: 'A038',
      invoiceNumber: 'INV-20261227-0089',
      source: 'cashier',
      orderType: 'dine_in',
      table: tables[7],
      customerName: 'Keluarga Santoso',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'card',
      waiter: users[2],
      createdAt: daysAgo(2, 13, 30),
      items: [
        { product: products[1], quantity: 3 },
        { product: products[3], quantity: 2 },
        { product: products[6], quantity: 2 },
        { product: products[9], quantity: 4 },
      ],
    }),
    buildOrder({
      id: 'ord-088',
      orderNumber: 'ORD-20261226-0088',
      queueNumber: 'A031',
      invoiceNumber: 'INV-20261226-0088',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[1],
      customerName: 'Maya Putri',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[1],
      createdAt: daysAgo(3, 18, 20),
      items: [
        { product: products[2], quantity: 2 },
        { product: products[7], quantity: 2 },
        { product: products[11], quantity: 1 },
      ],
    }),
    buildOrder({
      id: 'ord-087',
      orderNumber: 'ORD-20261225-0087',
      queueNumber: 'A029',
      invoiceNumber: 'INV-20261225-0087',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[0],
      customerName: 'Rizky Hidayat',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'ewallet',
      waiter: users[1],
      createdAt: daysAgo(4, 12, 45),
      items: [
        { product: products[0], quantity: 2 },
        { product: products[8], quantity: 2 },
      ],
    }),
    buildOrder({
      id: 'ord-086',
      orderNumber: 'ORD-20261224-0086',
      queueNumber: 'A021',
      invoiceNumber: 'INV-20261224-0086',
      source: 'cashier',
      orderType: 'takeaway',
      table: null,
      customerName: 'Bapak Arif',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'cash',
      waiter: users[2],
      createdAt: daysAgo(5, 16, 10),
      items: [
        { product: products[1], quantity: 2 },
        { product: products[6], quantity: 2 },
        { product: products[10], quantity: 2 },
      ],
    }),
    buildOrder({
      id: 'ord-085',
      orderNumber: 'ORD-20261223-0085',
      queueNumber: 'A019',
      invoiceNumber: 'INV-20261223-0085',
      source: 'qr',
      orderType: 'dine_in',
      table: tables[3],
      customerName: 'Lina Kartika',
      notes: '',
      orderStatus: 'completed',
      paymentStatus: 'paid',
      method: 'qris',
      waiter: users[1],
      createdAt: daysAgo(6, 14, 0),
      items: [
        { product: products[0], quantity: 1 },
        { product: products[2], quantity: 1 },
        { product: products[7], quantity: 2 },
      ],
    }),
  ];

  return {
    roles,
    users,
    sessions: [],
    categories,
    products,
    tables,
    orders: seeded.map((s) => s.order),
    payments: seeded.map((s) => s.payment),
    paymentWebhooks: seeded.map((s) => s.webhook).filter(Boolean) as PaymentWebhookLog[],
    sequence: {
      queue: 16,
      order: 105,
      invoice: 105,
    },
    lastResetDate: new Date().toISOString().slice(0, 10),
  };
}

export function loadDatabase(): DatabaseState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.orders)) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not load persisted store, recreating seed:', err);
  }
  const seed = createSeedState();
  saveDatabase(seed);
  return seed;
}

export function saveDatabase(state: DatabaseState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

export function sanitizeUser(user: StoredUser): User {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

export function getRolePermissions(state: DatabaseState, role: UserRole): string[] {
  return state.roles.find((r) => r.key === role)?.permissions ?? [];
}
