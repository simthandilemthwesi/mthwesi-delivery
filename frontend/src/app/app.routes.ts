import { Routes } from '@angular/router';
import { AuthGuard } from '@app/core/guards/auth.guard';
import { RoleGuard } from '@app/core/guards/role.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: '/auth/login',
    pathMatch: 'full',
  },
  {
    path: 'auth',
    loadChildren: () => import('@app/auth/auth.routes'),
    data: { layout: 'auth' },
  },
  {
    path: 'customer',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['customer'], layout: 'main' },
    loadChildren: () => import('@app/customer/customer.routes'),
  },
  {
    path: 'driver',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['driver'], layout: 'main' },
    loadChildren: () => import('@app/driver/driver.routes'),
  },
  {
    path: 'merchant',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['merchant'], layout: 'main' },
    loadChildren: () => import('@app/merchant/merchant.routes'),
  },
  {
    path: 'admin',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['admin'], layout: 'main' },
    loadChildren: () => import('@app/admin/admin.routes'),
  },
  {
    path: 'support',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['support', 'admin'], layout: 'main' },
    loadChildren: () => import('@app/support/support.routes'),
  },
  {
    path: '**',
    redirectTo: '/auth/login',
  },
];
