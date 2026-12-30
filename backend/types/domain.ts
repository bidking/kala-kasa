// Standalone copy of frontend/src/types/domain.ts so backend/ can be deployed independently to a VPS.
export type UserRole = 'admin' | 'waiter' | 'kitchen';

export type OrderStatus =
  | 'awaiting_payment'
  | 'paid'
  | 'pending'
  | 'processing'
  | 'ready'
  | 'delivering'
  | 'completed'
  | 'cancelled'
  | 'refunded';

export type PaymentStatus =
  | 'unpaid'
  | 'pending'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'refunded';

export type OrderSource = 'qr' | 'cashier';

export type OrderType = 'dine_in' | 'takeaway';

export type PaymentMethod = 'qris' | 'ewallet' | 'cash' | 'card';

export type TableStatus = 'available' | 'occupied' | 'reserved' | 'inactive';

export interface RoleDefinition {
  key: UserRole;
  name: string;
  description: string;
  permissions: string[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface AuthUser extends User {
  token: string;
  permissions: string[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  imageUrl: string | null;
  imageAccent: string;
  stock: number | null; // null = unlimited / made to order
  isAvailable: boolean;
  isFeatured: boolean;
  prepMinutes: number;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantTable {
  id: string;
  number: string;
  name: string;
  zone: string;
  capacity: number;
  status: TableStatus;
  qrToken: string;
  updatedAt: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  notes: string;
}

export interface OrderStatusHistoryEntry {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByName: string;
  changedByRole: string;
  note: string;
  createdAt: string;
}

export interface PaymentWebhookLog {
  id: string;
  paymentId: string;
  idempotencyKey: string;
  eventType: string;
  signatureValid: boolean;
  payloadSummary: string;
  duplicateIgnored: boolean;
  processedAt: string;
}

export interface PaymentAttempt {
  attemptNumber: number;
  midtransOrderId: string;
  snapToken: string | null;
  snapRedirectUrl: string | null;
  status: PaymentStatus;
  errorMessage?: string | null;
  createdAt: string;
  expiresAt: string | null;
}

export interface Payment {
  id: string;
  orderId: string;
  invoiceNumber: string;
  method: PaymentMethod;
  provider?: 'midtrans' | 'pos' | 'legacy_mock';
  amount: number;
  currency?: string;
  status: PaymentStatus;
  midtransOrderId?: string | null;
  midtransTransactionId?: string | null;
  snapToken?: string | null;
  snapRedirectUrl?: string | null;
  fraudStatus?: string | null;
  paymentType?: string | null;
  lastError?: string | null;
  attemptCount?: number;
  attempts?: PaymentAttempt[];
  qrisReference: string | null;
  qrisPayload: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSnapPayload {
  token: string;
  redirectUrl: string;
  midtransOrderId: string;
  clientKey: string;
  isProduction: boolean;
  expiresAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  queueNumber: string;
  source: OrderSource;
  orderType: OrderType;
  tableId: string | null;
  tableNumber: string | null;
  tableToken: string | null;
  customerName: string;
  notes: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  totalAmount: number;
  assignedWaiterId: string | null;
  assignedWaiterName: string | null;
  calledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payment: Payment | null;
  statusHistory: OrderStatusHistoryEntry[];
}

export interface CartItem {
  productId: string;
  name: string;
  price: number;
  imageUrl: string | null;
  imageAccent: string;
  quantity: number;
  notes: string;
  stock: number | null;
}

export interface DashboardSummary {
  totalTransactions: number;
  totalRevenue: number;
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  qrOrderCount: number;
  cashierOrderCount: number;
  averageOrderValue: number;
  revenueByDay: { date: string; label: string; revenue: number; orders: number }[];
  topProducts: {
    productId: string;
    productName: string;
    quantitySold: number;
    revenue: number;
  }[];
  recentOrders: Order[];
}

export interface RealtimeEventMessage {
  event:
    | 'Connected'
    | 'OrderCreated'
    | 'PaymentConfirmed'
    | 'OrderAssigned'
    | 'OrderSentToKitchen'
    | 'OrderProcessing'
    | 'OrderReady'
    | 'OrderDelivering'
    | 'OrderCompleted'
    | 'OrderCancelled'
    | 'OrderCalled'
    | 'MenuUpdated'
    | 'TableUpdated';
  payload: {
    orderId?: string;
    orderNumber?: string;
    queueNumber?: string;
    order?: Order;
    tableId?: string;
    message?: string;
  };
  timestamp: string;
}

export interface ApiErrorShape {
  message: string;
  errors?: Record<string, string>;
}
