import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe, CurrencyPipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';
import { FormsModule } from '@angular/forms';

interface Voucher {
  id: string;
  code: string;
  amount: number;
  purchaserName: string;
  recipientEmail: string;
  status: 'active' | 'redeemed' | 'expired' | 'voided';
  createdAt: any;
  redeemedAt?: any;
}

@Component({
  selector: 'app-admin-vouchers',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, AsyncPipe, FormsModule],
  templateUrl: './vouchers.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminVouchersComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  vouchers = signal<Voucher[]>([]);
  loading = signal(true);
  filterStatus = signal('');
  showIssueForm = signal(false);
  issuing = signal(false);

  issueForm = { amount: 100, recipientEmail: '', purchaserName: 'Admin' };

  constructor() {
    this.loadVouchers();
  }

  private loadVouchers(): void {
    this.firestore.getCollection<Voucher>('vouchers', [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((vouchers: Voucher[]) => {
      this.vouchers.set(vouchers);
      this.loading.set(false);
    });
  }

  filteredVouchers = () => {
    const filter = this.filterStatus();
    if (!filter) return this.vouchers();
    return this.vouchers().filter((v) => v.status === filter);
  };

  voidVoucher(voucherId: string): void {
    if (!confirm('Void this voucher?')) return;
    this.firestore.updateDoc<any>(`vouchers/${voucherId}`, { status: 'voided' }).subscribe({
      next: () => {
        this.notificationService.success('Voucher voided');
        this.loadVouchers();
      },
    });
  }

  issueVoucher(): void {
    if (!this.issueForm.recipientEmail || !this.issueForm.amount) {
      this.notificationService.warning('Fill all fields');
      return;
    }
    this.issuing.set(true);
    this.firestore.addDoc<any>('vouchers', {
      ...this.issueForm,
      code: `ADM-${Date.now().toString(36).toUpperCase()}`,
      status: 'active',
      createdAt: new Date().toISOString(),
    }).subscribe({
      next: () => {
        this.issuing.set(false);
        this.notificationService.success('Voucher issued');
        this.showIssueForm.set(false);
        this.loadVouchers();
      },
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      active: 'badge-success',
      redeemed: 'badge-info',
      expired: 'badge-warning',
      voided: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
