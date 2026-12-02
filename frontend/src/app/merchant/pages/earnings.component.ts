import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface Payout {
  id: string;
  amount: number;
  status: 'pending' | 'paid' | 'failed';
  period: string;
  createdAt: any;
  settledAt?: any;
}

@Component({
  selector: 'app-merchant-earnings',
  standalone: true,
  imports: [DatePipe, CurrencyPipe],
  templateUrl: './earnings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantEarningsComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  totalRevenue = signal(0);
  payouts = signal<Payout[]>([]);
  loading = signal(true);
  viewMode = signal<'daily' | 'weekly' | 'monthly'>('daily');

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<Payout>(`merchants/${user.uid}/payouts`, [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((payouts) => {
      this.payouts.set(payouts);
      this.totalRevenue.set(payouts.reduce((s, p) => s + (p.status === 'paid' ? p.amount : 0), 0));
      this.loading.set(false);
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      paid: 'badge-success',
      pending: 'badge-warning',
      failed: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
