import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';

interface Order {
  id: string;
  merchantName: string;
  items: { name: string; quantity: number }[];
  total: number;
  status: string;
  createdAt: any;
}

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [RouterLink, DatePipe, AsyncPipe],
  templateUrl: './orders.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdersComponent {
  private firestore = inject(FirestoreService);

  orders = signal<Order[]>([]);
  loading = signal(true);
  statusFilter = signal('');

  constructor() {
    this.loadOrders();
  }

  private loadOrders(): void {
    const userId = this.getUserId();
    if (!userId) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<Order>('orders', [
      this.firestore.whereEquals('customerId', userId),
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((orders) => {
      this.orders.set(orders);
      this.loading.set(false);
    });
  }

  private getUserId(): string {
    const stored = localStorage.getItem('mthwesi_user');
    if (stored) {
      try { return JSON.parse(stored).uid; } catch { return ''; }
    }
    return '';
  }

  filteredOrders = () => {
    const filter = this.statusFilter();
    if (!filter) return this.orders();
    return this.orders().filter((o) => o.status === filter);
  };

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      pending: 'badge-warning',
      confirmed: 'badge-info',
      preparing: 'badge-info',
      picked_up: 'badge-info',
      in_transit: 'badge-info',
      delivered: 'badge-success',
      completed: 'badge-success',
      cancelled: 'badge-danger',
      refunded: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }

  reorder(order: Order): void {
    // Reorder logic — navigate to merchant or re-add items
  }
}
