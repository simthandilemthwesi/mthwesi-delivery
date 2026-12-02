import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/admin/pages/dashboard.component').then((m) => m.AdminDashboardComponent),
  },
  {
    path: 'drivers',
    loadComponent: () => import('@app/admin/pages/drivers.component').then((m) => m.AdminDriversComponent),
  },
  {
    path: 'drivers/:id',
    loadComponent: () => import('@app/admin/pages/driver-detail.component').then((m) => m.AdminDriverDetailComponent),
  },
  {
    path: 'merchants',
    loadComponent: () => import('@app/admin/pages/merchants.component').then((m) => m.AdminMerchantsComponent),
  },
  {
    path: 'users',
    loadComponent: () => import('@app/admin/pages/users.component').then((m) => m.AdminUsersComponent),
  },
  {
    path: 'coupons',
    loadComponent: () => import('@app/admin/pages/coupons.component').then((m) => m.AdminCouponsComponent),
  },
  {
    path: 'vouchers',
    loadComponent: () => import('@app/admin/pages/vouchers.component').then((m) => m.AdminVouchersComponent),
  },
  {
    path: 'disputes',
    loadComponent: () => import('@app/admin/pages/disputes.component').then((m) => m.AdminDisputesComponent),
  },
  {
    path: 'reports',
    loadComponent: () => import('@app/admin/pages/reports.component').then((m) => m.AdminReportsComponent),
  },
  {
    path: 'settings',
    loadComponent: () => import('@app/admin/pages/settings.component').then((m) => m.AdminSettingsComponent),
  },
];
