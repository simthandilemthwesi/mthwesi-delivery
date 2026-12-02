import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { CartService } from '@app/core/services/cart.service';

interface Merchant {
  id: string;
  name: string;
  image: string;
  type: string;
  rating: number;
  deliveryTime: string;
  deliveryFee: number;
  isOpen: boolean;
}

interface Order {
  id: string;
  merchantName: string;
  status: string;
  total: number;
  createdAt: any;
}

@Component({
  selector: 'app-customer-dashboard',
  standalone: true,
  imports: [RouterLink, AsyncPipe, DatePipe],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDashboardComponent {
  private firestore = inject(FirestoreService);
  private cartService = inject(CartService);
  private router = inject(Router);

  cartCount = this.cartService.itemCount;
  recentOrders = signal<Order[]>([]);
  recommendedMerchants = signal<Merchant[]>([]);
  loading = signal(true);

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    this.firestore.getCollection<Order>('orders', [
      this.firestore.whereEquals('customerId', this.getUserId()),
      this.firestore.orderByField('createdAt', 'desc'),
      this.firestore.limitTo(5),
    ]).subscribe((orders) => {
      this.recentOrders.set(orders);
    });

    this.firestore.getCollection<Merchant>('merchants', [
      this.firestore.whereEquals('isOpen', true),
      this.firestore.limitTo(6),
    ]).subscribe((merchants) => {
      this.recommendedMerchants.set(merchants);
      this.loading.set(false);
    });
  }

  private getUserId(): string {
    const user = localStorage.getItem('mthwesi_user');
    if (user) {
      try { return JSON.parse(user).uid; } catch { return ''; }
    }
    return '';
  }

  navigateToBrowse(type: string): void {
    this.router.navigate(['/customer/browse', type]);
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      pending: 'badge-warning',
      confirmed: 'badge-info',
      preparing: 'badge-info',
      in_transit: 'badge-info',
      delivered: 'badge-success',
      cancelled: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
