import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe, CurrencyPipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface Earning {
  id: string;
  amount: number;
  jobId: string;
  date: any;
  status: 'pending' | 'paid' | 'cancelled';
}

@Component({
  selector: 'app-earnings',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, AsyncPipe],
  templateUrl: './earnings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EarningsComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  totalEarned = signal(0);
  thisWeek = signal(0);
  today = signal(0);
  transactions = signal<Earning[]>([]);
  loading = signal(true);

  constructor() {
    this.loadEarnings();
  }

  private loadEarnings(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<Earning>(`drivers/${user.uid}/earnings`, [
      this.firestore.orderByField('date', 'desc'),
      this.firestore.limitTo(50),
    ]).subscribe((earnings) => {
      this.transactions.set(earnings);
      this.totalEarned.set(earnings.reduce((sum, e) => sum + (e.status === 'paid' ? e.amount : 0), 0));

      const now = new Date();
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - now.getDay());
      weekStart.setHours(0, 0, 0, 0);

      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);

      this.thisWeek.set(
        earnings
          .filter((e) => {
            const d = e.date?.toDate?.() || new Date(e.date);
            return d >= weekStart && e.status === 'paid';
          })
          .reduce((s, e) => s + e.amount, 0)
      );

      this.today.set(
        earnings
          .filter((e) => {
            const d = e.date?.toDate?.() || new Date(e.date);
            return d >= todayStart && e.status === 'paid';
          })
          .reduce((s, e) => s + e.amount, 0)
      );

      this.loading.set(false);
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      paid: 'badge-success',
      pending: 'badge-warning',
      cancelled: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
