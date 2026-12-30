import axios, { AxiosError } from 'axios';
import type {
  AuthUser,
  Category,
  DashboardSummary,
  Order,
  OrderStatus,
  OrderType,
  Payment,
  PaymentMethod,
  PaymentWebhookLog,
  Product,
  PublicSnapPayload,
  RestaurantTable,
  RoleDefinition,
  TableStatus,
  User,
  UserRole,
} from '../types/domain';

const baseURL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export const apiClient = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  timeout: 15000,
});

// Attach staff auth token from persisted store automatically
apiClient.interceptors.request.use((config) => {
  try {
    const raw = localStorage.getItem('kalarasa_auth');
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: { user?: AuthUser | null } };
      const token = parsed.state?.user?.token;
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // ignore storage read issues
  }
  return config;
});

export function extractApiError(err: unknown, fallback = 'Terjadi kesalahan saat menghubungi server.'): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<{ message?: string }>;
    return axiosErr.response?.data?.message || axiosErr.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

// Unified API adapter matching Laravel 12 REST API endpoints
export const restaurantApi = {
  // Auth
  async login(email: string, password: string): Promise<AuthUser> {
    const { data } = await apiClient.post<AuthUser>('/api/auth/login', { email, password });
    return data;
  },
  async logout(): Promise<void> {
    await apiClient.post('/api/auth/logout');
  },
  async me(): Promise<AuthUser> {
    const { data } = await apiClient.get<AuthUser>('/api/auth/me');
    return data;
  },

  // Public Menu & Tables
  async getMenu(): Promise<{ categories: Category[]; products: Product[] }> {
    const { data } = await apiClient.get<{ categories: Category[]; products: Product[] }>('/api/menu');
    return data;
  },
  async getTables(): Promise<RestaurantTable[]> {
    const { data } = await apiClient.get<{ tables: RestaurantTable[] }>('/api/tables');
    return data.tables;
  },
  async getTableByToken(token: string): Promise<RestaurantTable> {
    const { data } = await apiClient.get<{ table: RestaurantTable }>(
      `/api/tables/${encodeURIComponent(token)}/menu`
    );
    return data.table;
  },

  // Display TV Queue
  async getDisplayQueue(): Promise<{
    processing: Order[];
    ready: Order[];
    completed: Order[];
    serverTime: string;
  }> {
    const { data } = await apiClient.get('/api/display/queue');
    return data;
  },

  // Orders & Payment
  async getPaymentConfig(): Promise<{
    isConfigured: boolean;
    isProduction: boolean;
    hasSignatureKey: boolean;
    hasNotificationUrl: boolean;
    hasClientKey: boolean;
    devSimulationEnabled: boolean;
  }> {
    const { data } = await apiClient.get('/api/payments/config');
    return data;
  },
  async createOrder(payload: {
    source: 'qr' | 'cashier';
    orderType: OrderType;
    tableToken?: string | null;
    tableId?: string | null;
    customerName?: string;
    notes?: string;
    paymentMethod: PaymentMethod;
    idempotencyKey?: string;
    items: { productId: string; quantity: number; notes?: string }[];
  }): Promise<{
    order: Order;
    payment: Payment;
    snap: PublicSnapPayload | null;
    duplicateIgnored?: boolean;
  }> {
    const request = {
      order_type: payload.orderType,
      table_token: payload.tableToken ?? undefined,
      table_id: payload.tableId ? Number(payload.tableId) : undefined,
      customer_name: payload.customerName,
      notes: payload.notes,
      payment_method: payload.paymentMethod,
      idempotency_key: payload.idempotencyKey,
      items: payload.items.map((item) => ({
        product_id: Number(item.productId),
        quantity: item.quantity,
        notes: item.notes,
      })),
    };
    const endpoint = payload.source === 'qr' ? '/api/customer/orders' : '/api/waiter/orders';
    const { data } = await apiClient.post(endpoint, request);
    return { ...data, snap: data.snap ?? null };
  },
  async getOrderByNumber(orderNumber: string): Promise<Order> {
    const { data } = await apiClient.get<{ order: Order }>(
      `/api/customer/orders/${encodeURIComponent(orderNumber)}`
    );
    return data.order;
  },
  async simulatePaymentWebhook(
    paymentId: string,
    status: 'paid' | 'failed' | 'expired',
    idempotencyKey?: string
  ): Promise<{ message: string; duplicateIgnored: boolean; order: Order | null }> {
    const { data } = await apiClient.post(`/api/payments/${paymentId}/simulate-webhook`, {
      status,
      idempotencyKey,
    });
    return data;
  },
  async retryOrderPayment(orderNumber: string, paymentMethod: PaymentMethod): Promise<{
    order: Order;
    payment: Payment;
    snap: PublicSnapPayload | null;
    alreadyPaid?: boolean;
    message?: string;
  }> {
    const { data } = await apiClient.post(
      `/api/customer/orders/${encodeURIComponent(orderNumber)}/payments`,
      { payment_method: paymentMethod }
    );
    return data;
  },
  async cancelOrderPayment(orderId: string): Promise<Order> {
    const { data } = await apiClient.post<{ order: Order }>(`/api/orders/${orderId}/cancel-payment`);
    return data.order;
  },

  // Waiter & Kitchen Operations
  async getOrders(params?: {
    source?: string;
    status?: string;
    includeAwaiting?: boolean;
  }): Promise<Order[]> {
    const { data } = await apiClient.get<{ orders: Order[] }>('/api/waiter/orders', { params });
    return data.orders;
  },
  async getOrderById(id: string): Promise<Order> {
    const { data } = await apiClient.get<{ order: Order }>(`/api/waiter/orders/${id}`);
    return data.order;
  },
  async getKitchenOrders(): Promise<Order[]> {
    const { data } = await apiClient.get<{ orders: Order[] }>('/api/kitchen/orders');
    return data.orders;
  },
  async assignOrder(id: string): Promise<Order> {
    const { data } = await apiClient.patch<{ order: Order }>(`/api/waiter/orders/${id}/assign`);
    return data.order;
  },
  async callOrder(id: string, role: 'waiter' | 'kitchen' = 'waiter'): Promise<Order> {
    const { data } = await apiClient.post<{ order: Order }>(`/api/${role}/orders/${id}/call`);
    return data.order;
  },
  async updateOrderStatus(id: string, status: OrderStatus, note?: string): Promise<Order> {
    const { data } = await apiClient.patch<{ order: Order }>(`/api/waiter/orders/${id}/status`, {
      status,
      note,
    });
    return data.order;
  },
  async updateKitchenOrderStatus(id: string, status: OrderStatus, note?: string): Promise<Order> {
    const { data } = await apiClient.patch<{ order: Order }>(`/api/kitchen/orders/${id}/status`, {
      status,
      note,
    });
    return data.order;
  },

  // Backoffice / Admin
  async getDashboard(): Promise<DashboardSummary> {
    const { data } = await apiClient.get<DashboardSummary>('/api/admin/dashboard');
    return data;
  },
  async getReports(days: number): Promise<DashboardSummary> {
    const { data } = await apiClient.get<DashboardSummary>('/api/admin/reports', {
      params: { days },
    });
    return data;
  },
  async getTransactions(params?: {
    status?: string;
    from?: string;
    to?: string;
  }): Promise<
    {
      payment: Payment;
      order: Order | null;
      webhooks: PaymentWebhookLog[];
    }[]
  > {
    const { data } = await apiClient.get('/api/admin/transactions', { params });
    return data.transactions;
  },
  async getUsers(): Promise<{ users: User[]; roles: RoleDefinition[] }> {
    const { data } = await apiClient.get('/api/admin/users');
    return data;
  },
  async createUser(payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }): Promise<User> {
    const { data } = await apiClient.post<{ user: User }>('/api/admin/users', payload);
    return data.user;
  },
  async updateUser(
    id: string,
    payload: Partial<{ name: string; role: UserRole; isActive: boolean; password: string }>
  ): Promise<User> {
    const { data } = await apiClient.patch<{ user: User }>(`/api/admin/users/${id}`, payload);
    return data.user;
  },
  async getAdminCategories(): Promise<Category[]> {
    const { data } = await apiClient.get<{ categories: Category[] }>('/api/admin/categories');
    return data.categories;
  },
  async createCategory(payload: {
    name: string;
    description?: string;
    sortOrder?: number;
    isActive?: boolean;
  }): Promise<Category> {
    const { data } = await apiClient.post<{ category: Category }>('/api/admin/categories', payload);
    return data.category;
  },
  async updateCategory(
    id: string,
    payload: Partial<{ name: string; description: string; sortOrder: number; isActive: boolean }>
  ): Promise<Category> {
    const { data } = await apiClient.patch<{ category: Category }>(
      `/api/admin/categories/${id}`,
      payload
    );
    return data.category;
  },
  async deleteCategory(id: string): Promise<void> {
    await apiClient.delete(`/api/admin/categories/${id}`);
  },
  async createProduct(payload: {
    categoryId: string;
    name: string;
    description?: string;
    price: number;
    imageUrl?: string | null;
    imageAccent?: string;
    stock?: number | null;
    isAvailable?: boolean;
    isFeatured?: boolean;
    prepMinutes?: number;
  }): Promise<Product> {
    const { data } = await apiClient.post<{ product: Product }>('/api/admin/products', payload);
    return data.product;
  },
  async updateProduct(
    id: string,
    payload: Partial<{
      categoryId: string;
      name: string;
      description: string;
      price: number;
      imageUrl: string | null;
      imageAccent: string;
      stock: number | null;
      isAvailable: boolean;
      isFeatured: boolean;
      prepMinutes: number;
    }>
  ): Promise<Product> {
    const { data } = await apiClient.patch<{ product: Product }>(
      `/api/admin/products/${id}`,
      payload
    );
    return data.product;
  },
  async deleteProduct(id: string): Promise<void> {
    await apiClient.delete(`/api/admin/products/${id}`);
  },
  async createTable(payload: {
    number: string;
    name?: string;
    zone?: string;
    capacity: number;
    status?: TableStatus;
  }): Promise<RestaurantTable> {
    const { data } = await apiClient.post<{ table: RestaurantTable }>('/api/admin/tables', payload);
    return data.table;
  },
  async updateTable(
    id: string,
    payload: Partial<{
      number: string;
      name: string;
      zone: string;
      capacity: number;
      status: TableStatus;
    }>
  ): Promise<RestaurantTable> {
    const { data } = await apiClient.patch<{ table: RestaurantTable }>(
      `/api/admin/tables/${id}`,
      payload
    );
    return data.table;
  },
  async regenerateTableQr(id: string): Promise<RestaurantTable> {
    const { data } = await apiClient.post<{ table: RestaurantTable }>(
      `/api/admin/tables/${id}/regenerate-qr`
    );
    return data.table;
  },
  async deleteTable(id: string): Promise<void> {
    await apiClient.delete(`/api/admin/tables/${id}`);
  },
};
