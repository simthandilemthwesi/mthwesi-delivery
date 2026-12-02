import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Order {
  id: string;
  customerName: string;
  customerId: string;
  customerPhone: string;
  items: { name: string; quantity: number; price: number; image?: string }[];
  total: number;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  status: string;
  specialInstructions: string;
  deliveryAddress: any;
  deliveryType: string;
  driverName?: string;
  driverPhone?: string;
  createdAt: any;
}

@Component({
  selector: 'app-merchant-order-detail',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe],
  templateUrl: './order-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantOrderDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  order = signal<Order | null>(null);
  loading = signal(true);

  constructor() {
    this.route.params.subscribe((params) => {
      this.loadOrder(params['id']);
    });
  }

  private loadOrder(id: string): void {
    this.firestore.docObserver<Order>(`orders/${id}`).subscribe((order) => {
      this.order.set(order);
      this.loading.set(false);
    });
  }

  updateStatus(status: string): void {
    const order = this.order();
    if (!order) return;

    this.firestore.updateDoc<any>(`orders/${order.id}`, { status }).subscribe({
      next: () => {
        this.notificationService.success(`Order ${status}`);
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
