import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser, UserRole } from '../types/domain';
import { restaurantApi } from '../services/api';

interface AuthState {
  user: AuthUser | null;
  setUser: (user: AuthUser | null) => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  hasRole: (roles: UserRole[]) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      setUser: (user) => set({ user }),
      login: async (email, password) => {
        const user = await restaurantApi.login(email, password);
        set({ user });
        return user;
      },
      logout: async () => {
        try {
          if (get().user) {
            await restaurantApi.logout();
          }
        } catch {
          // clear local session regardless
        }
        set({ user: null });
      },
      hasRole: (roles) => {
        const current = get().user;
        return Boolean(current && roles.includes(current.role));
      },
    }),
    {
      name: 'kalarasa_auth',
    }
  )
);
