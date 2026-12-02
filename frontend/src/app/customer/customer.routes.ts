import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/customer/pages/dashboard.component').then((m) => m.CustomerDashboardComponent),
  },
  {
    path: 'browse/:type',
    loadComponent: () => import('@app/customer/pages/browse.component').then((m) => m.BrowseComponent),
  },
  {
    path: 'merchant/:id',
    loadComponent: () => import('@app/customer/pages/merchant-detail.component').then((m) => m.MerchantDetailComponent),
  },
  {
    path: 'cart',
    loadComponent: () => import('@app/customer/pages/cart.component').then((m) => m.CartComponent),
  },
  {
    path: 'checkout',
    loadComponent: () => import('@app/customer/pages/checkout.component').then((m) => m.CheckoutComponent),
  },
  {
    path: 'orders',
    loadComponent: () => import('@app/customer/pages/orders.component').then((m) => m.OrdersComponent),
  },
  {
    path: 'order/:id',
    loadComponent: () => import('@app/customer/pages/order-detail.component').then((m) => m.OrderDetailComponent),
  },
  {
    path: 'vouchers',
    loadComponent: () => import('@app/customer/pages/vouchers.component').then((m) => m.VouchersComponent),
  },
  {
    path: 'wallet',
    loadComponent: () => import('@app/customer/pages/wallet.component').then((m) => m.WalletComponent),
  },
  {
    path: 'settings',
    loadComponent: () => import('@app/customer/pages/settings.component').then((m) => m.SettingsComponent),
  },
];
