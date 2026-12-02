import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Voucher {
  id: string;
  amount: number;
  recipientEmail: string;
  message: string;
  status: 'active' | 'redeemed' | 'expired';
  createdAt: any;
  code: string;
}

@Component({
  selector: 'app-vouchers',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './vouchers.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VouchersComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);

  selectedAmount = 100;
  customAmount = 0;
  recipientEmail = '';
  message = '';
  showCustom = signal(false);
  purchasing = signal(false);

  purchasedVouchers = signal<Voucher[]>([]);
  loadingVouchers = signal(true);

  presetAmounts = [50, 100, 200, 500];

  constructor() {
    this.loadVouchers();
  }

  private loadVouchers(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loadingVouchers.set(false);
      return;
    }

    this.firestore.getCollection<Voucher>(`users/${user.uid}/vouchers`, [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((vouchers) => {
      this.purchasedVouchers.set(vouchers);
      this.loadingVouchers.set(false);
    });
  }

  get amount(): number {
    return this.showCustom() ? this.customAmount : this.selectedAmount;
  }

  purchase(): void {
    if (!this.recipientEmail.trim()) {
      this.notificationService.warning('Please enter recipient email');
      return;
    }

    if (this.amount < 10) {
      this.notificationService.warning('Minimum voucher amount is R10');
      return;
    }

    this.purchasing.set(true);
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.purchasing.set(false);
      return;
    }

    const voucher = {
      amount: this.amount,
      recipientEmail: this.recipientEmail,
      message: this.message,
      status: 'active',
      purchaserId: user.uid,
      purchaserName: user.displayName,
      code: `VCH-${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };

    this.firestore.addDoc<any>(`users/${user.uid}/vouchers`, voucher).subscribe({
      next: () => {
        this.purchasing.set(false);
        this.notificationService.success('Voucher purchased successfully!');
        this.recipientEmail = '';
        this.message = '';
        this.loadVouchers();
      },
      error: () => {
        this.purchasing.set(false);
        this.notificationService.error('Failed to purchase voucher');
      },
    });
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      active: 'badge-success',
      redeemed: 'badge-info',
      expired: 'badge-danger',
    };
    return map[status] || 'badge-info';
  }
}
