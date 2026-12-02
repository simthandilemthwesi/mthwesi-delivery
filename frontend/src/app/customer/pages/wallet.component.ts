import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface Transaction {
  id: string;
  type: 'topup' | 'payment' | 'refund' | 'voucher';
  amount: number;
  description: string;
  status: string;
  createdAt: any;
}

@Component({
  selector: 'app-wallet',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './wallet.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WalletComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  balance = signal(0);
  transactions = signal<Transaction[]>([]);
  loading = signal(true);
  topupAmount = 0;
  showTopupModal = signal(false);

  constructor() {
    this.loadWallet();
  }

  private loadWallet(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getDoc<any>(`wallets/${user.uid}`).subscribe((wallet) => {
      if (wallet) {
        this.balance.set(wallet.balance || 0);
      }
      this.loading.set(false);
    });

    this.firestore.getCollection<Transaction>(`wallets/${user.uid}/transactions`, [
      this.firestore.orderByField('createdAt', 'desc'),
      this.firestore.limitTo(20),
    ]).subscribe((txns) => {
      this.transactions.set(txns);
    });
  }

  getStatusClass(status: string): string {
    return status === 'completed' ? 'badge-success' : status === 'pending' ? 'badge-warning' : 'badge-danger';
  }
}
