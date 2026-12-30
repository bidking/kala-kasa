import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from './components/common/Feedback';
import { HubPage } from './modules/hub/HubPage';
import { CustomerMenuPage } from './modules/customer/MenuPage';
import { CustomerCartPage } from './modules/customer/CartPage';
import { CustomerCheckoutPage } from './modules/customer/CheckoutPage';
import { OrderTrackingPage } from './modules/customer/OrderTrackingPage';
import { WaiterLayout } from './modules/waiter/WaiterLayout';
import { WaiterOrdersPage } from './modules/waiter/WaiterOrdersPage';
import { WaiterOrderDetailPage } from './modules/waiter/WaiterOrderDetailPage';
import { CashierPosPage } from './modules/waiter/CashierPosPage';
import { TvQueueDisplayPage } from './modules/display/TvQueueDisplayPage';
import { KitchenDisplayPage } from './modules/kitchen/KitchenDisplayPage';
import { AdminLayout } from './modules/backoffice/AdminLayout';
import { AdminDashboardPage } from './modules/backoffice/AdminDashboardPage';
import { AdminMenuPage } from './modules/backoffice/AdminMenuPage';
import { AdminCategoriesPage } from './modules/backoffice/AdminCategoriesPage';
import { AdminTablesPage } from './modules/backoffice/AdminTablesPage';
import { AdminUsersPage } from './modules/backoffice/AdminUsersPage';
import { AdminTransactionsPage } from './modules/backoffice/AdminTransactionsPage';
import { AdminReportsPage } from './modules/backoffice/AdminReportsPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Landing Hub connecting all 5 interfaces */}
        <Route path="/" element={<HubPage />} />

        {/* Module 1: Customer QR Ordering */}
        <Route path="/menu/:tableToken" element={<CustomerMenuPage />} />
        <Route path="/cart" element={<CustomerCartPage />} />
        <Route path="/checkout" element={<CustomerCheckoutPage />} />
        <Route path="/order/:orderNumber" element={<OrderTrackingPage />} />

        {/* Module 2: Waiter / Cashier POS (Role-protected) */}
        <Route path="/waiter" element={<WaiterLayout />}>
          <Route index element={<Navigate to="/waiter/orders" replace />} />
          <Route path="orders" element={<WaiterOrdersPage />} />
          <Route path="orders/:id" element={<WaiterOrderDetailPage />} />
          <Route path="cashier" element={<CashierPosPage />} />
        </Route>

        {/* Module 3: Restaurant TV Queue Display */}
        <Route path="/display" element={<TvQueueDisplayPage />} />
        <Route path="/display/queue" element={<TvQueueDisplayPage />} />

        {/* Module 4: Kitchen Display System (Role-protected) */}
        <Route path="/kitchen" element={<KitchenDisplayPage />} />
        <Route path="/kitchen/orders" element={<KitchenDisplayPage />} />

        {/* Module 5: Backoffice / Admin (Role-protected) */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboardPage />} />
          <Route path="menu" element={<AdminMenuPage />} />
          <Route path="categories" element={<AdminCategoriesPage />} />
          <Route path="tables" element={<AdminTablesPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="transactions" element={<AdminTransactionsPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastContainer />
    </BrowserRouter>
  );
}
