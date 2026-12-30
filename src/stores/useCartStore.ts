import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, Product } from '../types/domain';

interface CartState {
  tableToken: string | null;
  tableNumber: string | null;
  tableName: string | null;
  items: CartItem[];
  orderNotes: string;
  customerName: string;
  setTableContext: (ctx: { tableToken: string; tableNumber: string; tableName: string }) => void;
  addItem: (product: Product, quantity?: number, notes?: string) => void;
  updateQuantity: (productId: string, notes: string, quantity: number) => void;
  removeItem: (productId: string, notes: string) => void;
  setOrderNotes: (notes: string) => void;
  setCustomerName: (name: string) => void;
  clearCart: () => void;
  getCount: () => number;
  getSubtotal: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      tableToken: null,
      tableNumber: null,
      tableName: null,
      items: [],
      orderNotes: '',
      customerName: '',
      setTableContext: ({ tableToken, tableNumber, tableName }) => {
        const currentToken = get().tableToken;
        // Switching to a different table QR resets the cart cleanly to prevent cross-table orders
        if (currentToken && currentToken !== tableToken) {
          set({ tableToken, tableNumber, tableName, items: [], orderNotes: '' });
        } else {
          set({ tableToken, tableNumber, tableName });
        }
      },
      addItem: (product, quantity = 1, notes = '') => {
        const cleanNotes = notes.trim();
        const items = [...get().items];
        const idx = items.findIndex(
          (i) => i.productId === product.id && i.notes === cleanNotes
        );
        if (idx >= 0) {
          const nextQty = items[idx].quantity + quantity;
          const capped =
            product.stock !== null ? Math.min(nextQty, product.stock) : nextQty;
          items[idx] = { ...items[idx], quantity: capped, price: product.price, stock: product.stock };
        } else {
          items.push({
            productId: product.id,
            name: product.name,
            price: product.price,
            imageUrl: product.imageUrl,
            imageAccent: product.imageAccent,
            quantity,
            notes: cleanNotes,
            stock: product.stock,
          });
        }
        set({ items });
      },
      updateQuantity: (productId, notes, quantity) => {
        if (quantity <= 0) {
          get().removeItem(productId, notes);
          return;
        }
        set({
          items: get().items.map((item) => {
            if (item.productId === productId && item.notes === notes) {
              const capped = item.stock !== null ? Math.min(quantity, item.stock) : quantity;
              return { ...item, quantity: capped };
            }
            return item;
          }),
        });
      },
      removeItem: (productId, notes) => {
        set({
          items: get().items.filter(
            (item) => !(item.productId === productId && item.notes === notes)
          ),
        });
      },
      setOrderNotes: (orderNotes) => set({ orderNotes }),
      setCustomerName: (customerName) => set({ customerName }),
      clearCart: () => set({ items: [], orderNotes: '' }),
      getCount: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
      getSubtotal: () =>
        get().items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    }),
    {
      name: 'kalarasa_qr_cart',
    }
  )
);
