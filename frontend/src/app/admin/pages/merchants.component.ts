import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Merchant {
  id: string;
  displayName: string;
  email: string;
  name: string;
  type: string;
  status: string;
  isActive: boolean;
  rating: number;
  totalOrders: number;
}

@Component({
  selector: 'app-admin-merchants',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './merchants.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminMerchantsComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  merchants = signal<Merchant[]>([]);
  loading = signal(true);
  searchQuery = signal('');
  statusFilter = signal('');

  constructor() {
    this.loadMerchants();
  }

  private loadMerchants(): void {
    this.firestore.getCollection<Merchant>('users', [
      this.firestore.whereEquals('role', 'merchant'),
    ]).subscribe((merchants: Merchant[]) => {
      this.merchants.set(merchants);
      this.loading.set(false);
    });
  }

  filteredMerchants = () => {
    let list = this.merchants();
    const query = this.searchQuery().toLowerCase();
    const status = this.statusFilter();
    if (query) list = list.filter((m) => m.name?.toLowerCase().includes(query) || m.email?.toLowerCase().includes(query));
    if (status) list = list.filter((m) => m.status === status);
    return list;
  };

  toggleStatus(merchant: Merchant): void {
    this.firestore.updateDoc<any>(`users/${merchant.id}`, { isActive: !merchant.isActive }).subscribe({
      next: () => this.notificationService.success(merchant.isActive ? 'Merchant suspended' : 'Merchant activated'),
    });
  }
}
