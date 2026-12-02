import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@app/support/pages/dashboard.component').then((m) => m.SupportDashboardComponent),
  },
  {
    path: 'tickets',
    loadComponent: () => import('@app/support/pages/tickets.component').then((m) => m.TicketsComponent),
  },
  {
    path: 'ticket/:id',
    loadComponent: () => import('@app/support/pages/ticket-detail.component').then((m) => m.TicketDetailComponent),
  },
];
