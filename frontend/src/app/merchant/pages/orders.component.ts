import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AsyncPipe, DatePipe, CurrencyPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Order {
  id: string;
  customerName: string;
  customerId: string;
  items: { name: string; quantity: number; price: number }[];
  total: number;
  status: string;
  specialInstructions: string;
  createdAt: any;
  timer?: number;
}

@Component({
  selector: 'app-merchant-orders',
  standalone: true,
  imports: [RouterLink, AsyncPipe, DatePipe, CurrencyPipe],
  templateUrl: './orders.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantOrdersComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  orders = signal<Order[]>([]);
  loading = signal(true);
  activeTab = signal<'new' | 'accepted' | 'preparing' | 'ready'>('new');

  constructor() {
    this.loadOrders();
  }

  private loadOrders(): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    const statusFilter = this.activeTab() === 'new' ? 'pending' : this.activeTab();
    this.firestore.getCollection<Order>('orders', [
      this.firestore.whereEquals('merchantId', user.uid),
      this.firestore.whereEquals('status', statusFilter),
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((orders: Order[]) => {
      this.orders.set(orders);
      this.loading.set(false);
    });
  }

  switchTab(tab: 'new' | 'accepted' | 'preparing' | 'ready'): void {
    this.activeTab.set(tab);
    this.loading.set(true);
    this.loadOrders();
  }

  acceptOrder(orderId: string): void {
    this.updateOrderStatus(orderId, 'confirmed');
  }

  startPreparing(orderId: string): void {
    this.updateOrderStatus(orderId, 'preparing');
  }

  markReady(orderId: string): void {
    this.updateOrderStatus(orderId, 'ready');
  }

  rejectOrder(orderId: string): void {
    this.updateOrderStatus(orderId, 'cancelled');
  }

  private updateOrderStatus(orderId: string, status: string): void {
    this.firestore.updateDoc<any>(`orders/${orderId}`, { status }).subscribe({
      next: () => {
        this.notificationService.success(`Order ${status}`);
        this.loadOrders();
      },
      error: () => {
        this.notificationService.error('Failed to update order');
      },
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      pending: 'badge-warning',
      confirmed: 'badge-info',
      preparing: 'badge-info',
      ready: 'badge-success',
      in_transit: 'badge-info',
      delivered: 'badge-success',
      cancelled: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
