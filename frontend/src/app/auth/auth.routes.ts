import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('@app/auth/pages/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('@app/auth/pages/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('@app/auth/pages/forgot-password.component').then((m) => m.ForgotPasswordComponent),
  },
  {
    path: 'verify-email',
    loadComponent: () => import('@app/auth/pages/verify-email.component').then((m) => m.VerifyEmailComponent),
  },
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },
];
