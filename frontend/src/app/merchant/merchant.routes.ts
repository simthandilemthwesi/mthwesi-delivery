import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/merchant/pages/dashboard.component').then((m) => m.MerchantDashboardComponent),
  },
  {
    path: 'menu',
    loadComponent: () => import('@app/merchant/pages/menu.component').then((m) => m.MenuComponent),
  },
  {
    path: 'add-item',
    loadComponent: () => import('@app/merchant/pages/menu-item-form.component').then((m) => m.MenuItemFormComponent),
  },
  {
    path: 'edit-item/:id',
    loadComponent: () => import('@app/merchant/pages/menu-item-form.component').then((m) => m.MenuItemFormComponent),
  },
  {
    path: 'orders',
    loadComponent: () => import('@app/merchant/pages/orders.component').then((m) => m.MerchantOrdersComponent),
  },
  {
    path: 'order/:id',
    loadComponent: () => import('@app/merchant/pages/order-detail.component').then((m) => m.MerchantOrderDetailComponent),
  },
  {
    path: 'earnings',
    loadComponent: () => import('@app/merchant/pages/earnings.component').then((m) => m.MerchantEarningsComponent),
  },
  {
    path: 'settings',
    loadComponent: () => import('@app/merchant/pages/settings.component').then((m) => m.MerchantSettingsComponent),
  },
];
