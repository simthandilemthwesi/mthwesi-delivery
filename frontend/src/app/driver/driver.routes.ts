import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/driver/pages/dashboard.component').then((m) => m.DriverDashboardComponent),
  },
  {
    path: 'jobs',
    loadComponent: () => import('@app/driver/pages/jobs.component').then((m) => m.JobsComponent),
  },
  {
    path: 'job/:id',
    loadComponent: () => import('@app/driver/pages/job-detail.component').then((m) => m.JobDetailComponent),
  },
  {
    path: 'earnings',
    loadComponent: () => import('@app/driver/pages/earnings.component').then((m) => m.EarningsComponent),
  },
  {
    path: 'documents',
    loadComponent: () => import('@app/driver/pages/documents.component').then((m) => m.DocumentsComponent),
  },
  {
    path: 'profile',
    loadComponent: () => import('@app/driver/pages/profile.component').then((m) => m.ProfileComponent),
  },
  {
    path: 'settings',
    loadComponent: () => import('@app/driver/pages/settings.component').then((m) => m.SettingsComponent),
  },
];
