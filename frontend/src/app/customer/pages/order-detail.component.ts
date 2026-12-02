import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { OrderTimelineComponent } from '@app/customer/components/order-timeline.component';
import { LiveTrackingComponent } from '@app/customer/components/live-tracking.component';

interface Order {
  id: string;
  merchantName: string;
  merchantId: string;
  customerId: string;
  items: { name: string; quantity: number; price: number; image?: string }[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  serviceFee: number;
  total: number;
  status: string;
  deliveryAddress: any;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
  driverLocation?: { lat: number; lng: number };
  createdAt: any;
  updatedAt: any;
}

@Component({
  selector: 'app-order-detail',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, AsyncPipe, OrderTimelineComponent, LiveTrackingComponent],
  templateUrl: './order-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);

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
    };
    return map[status] || 'badge-info';
  }

  chatWithDriver(): void {
    // Open chat widget with driver
  }

  downloadInvoice(): void {
    // Generate and download PDF invoice
  }

  rateDelivery(): void {
    // Open rating modal
  }
}
