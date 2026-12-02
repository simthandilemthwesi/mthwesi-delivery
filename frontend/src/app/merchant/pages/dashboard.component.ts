import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface MerchantOrder {
  id: string;
  customerName: string;
  items: { name: string; quantity: number }[];
  total: number;
  status: string;
  createdAt: any;
}

@Component({
  selector: 'app-merchant-dashboard',
  standalone: true,
  imports: [RouterLink, AsyncPipe, DatePipe],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantDashboardComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  todayOrders = signal(0);
  revenue = signal(0);
  activeOrders = signal(0);
  rating = signal(4.5);
  recentOrders = signal<MerchantOrder[]>([]);
  loading = signal(true);

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<MerchantOrder>('orders', [
      this.firestore.whereEquals('merchantId', user.uid),
      this.firestore.orderByField('createdAt', 'desc'),
      this.firestore.limitTo(10),
    ]).subscribe((orders) => {
      this.recentOrders.set(orders);
      this.todayOrders.set(orders.filter((o) => o.status !== 'cancelled').length);
      this.revenue.set(orders.reduce((s, o) => s + o.total, 0));
      this.activeOrders.set(orders.filter((o) => ['pending', 'confirmed', 'preparing'].includes(o.status)).length);
      this.loading.set(false);
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      pending: 'badge-warning',
      confirmed: 'badge-info',
      preparing: 'badge-info',
      ready: 'badge-info',
      in_transit: 'badge-info',
      delivered: 'badge-success',
      cancelled: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
