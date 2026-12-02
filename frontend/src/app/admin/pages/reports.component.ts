import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe, CurrencyPipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';

@Component({
  selector: 'app-admin-reports',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, AsyncPipe],
  templateUrl: './reports.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminReportsComponent {
  private firestore = inject(FirestoreService);

  reportType = signal<'sales' | 'drivers' | 'users'>('sales');
  loading = signal(true);
  data = signal<any[]>([]);

  constructor() {
    this.loadReport();
  }

   changeReportType(key: 'sales' | 'drivers' | 'users'): void {
     this.reportType.set(key);
     this.loadReport();
   }

  loadReport(): void {
    this.loading.set(true);
    const type = this.reportType();

    if (type === 'sales') {
      this.firestore.getCollection<any>('orders', [
        this.firestore.orderByField('createdAt', 'desc'),
        this.firestore.limitTo(100),
      ]).subscribe((orders: unknown[]) => {
        this.data.set(orders);
        this.loading.set(false);
      });
    } else if (type === 'drivers') {
      this.firestore.getCollection<any>('users', [
        this.firestore.whereEquals('role', 'driver'),
      ]).subscribe((drivers: unknown[]) => {
        this.data.set(drivers);
        this.loading.set(false);
      });
    } else {
      this.firestore.getCollection<any>('users', [
        this.firestore.orderByField('createdAt', 'desc'),
        this.firestore.limitTo(100),
      ]).subscribe((users: unknown[]) => {
        this.data.set(users);
        this.loading.set(false);
      });
    }
  }

  exportCSV(): void {
    const rows = this.data();
    if (rows.length === 0) return;

    const headers = Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object');
    const csv = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] || '')).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.reportType()}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  exportPDF(): void {
    // PDF export stub — would use a library like jspdf
    alert('PDF export would be triggered here');
  }
}
