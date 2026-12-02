import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';

interface KPI {
  totalUsers: number;
  activeDrivers: number;
  ordersToday: number;
  revenue: number;
  pendingApprovals: number;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [RouterLink, AsyncPipe, DatePipe],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardComponent {
  private firestore = inject(FirestoreService);

  kpis = signal<KPI>({
    totalUsers: 0,
    activeDrivers: 0,
    ordersToday: 0,
    revenue: 0,
    pendingApprovals: 0,
  });
  loading = signal(true);
  recentActivity = signal<any[]>([]);

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    this.firestore.getCollection<any>('users').subscribe((users: unknown[]) => {
      this.kpis.update((k) => ({ ...k, totalUsers: users.length }));
    });

    this.firestore.getCollection<any>('orders', [
      this.firestore.orderByField('createdAt', 'desc'),
      this.firestore.limitTo(10),
    ]).subscribe((orders: unknown[]) => {
      this.kpis.update((k) => ({ ...k, ordersToday: orders.length }));
      this.recentActivity.set(orders);
      this.loading.set(false);
    });
  }
}
