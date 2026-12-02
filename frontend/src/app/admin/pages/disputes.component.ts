import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { DatePipe, AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Dispute {
  id: string;
  orderId: string;
  customerName: string;
  subject: string;
  description: string;
  status: 'open' | 'escalated' | 'resolved';
  priority: 'low' | 'medium' | 'high';
  messages: { text: string; sender: string; timestamp: number }[];
  createdAt: any;
  resolution?: string;
}

@Component({
  selector: 'app-admin-disputes',
  standalone: true,
  imports: [DatePipe, AsyncPipe, FormsModule],
  templateUrl: './disputes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDisputesComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  disputes = signal<Dispute[]>([]);
  loading = signal(true);
  selectedDispute = signal<Dispute | null>(null);
  replyText = '';
  resolutionNote = '';

  constructor() {
    this.loadDisputes();
  }

  private loadDisputes(): void {
    this.firestore.getCollection<Dispute>('disputes', [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((disputes: Dispute[]) => {
      this.disputes.set(disputes);
      this.loading.set(false);
    });
  }

  selectDispute(dispute: Dispute): void {
    this.selectedDispute.set(dispute);
    this.resolutionNote = '';
  }

  sendReply(): void {
    const dispute = this.selectedDispute();
    if (!dispute || !this.replyText.trim()) return;

    const message = { text: this.replyText, sender: 'admin', timestamp: Date.now() };
    this.firestore.updateDoc<any>(`disputes/${dispute.id}`, {
      messages: [...(dispute.messages || []), message],
    }).subscribe({
      next: () => {
        this.replyText = '';
        this.loadDisputes();
        this.notificationService.success('Reply sent');
      },
    });
  }

  escalateDispute(disputeId: string): void {
    this.firestore.updateDoc<any>(`disputes/${disputeId}`, { status: 'escalated' }).subscribe({
      next: () => {
        this.notificationService.success('Dispute escalated');
        this.loadDisputes();
      },
    });
  }

  resolveDispute(disputeId: string): void {
    if (!this.resolutionNote.trim()) {
      this.notificationService.warning('Please add a resolution note');
      return;
    }
    this.firestore.updateDoc<any>(`disputes/${disputeId}`, {
      status: 'resolved',
      resolution: this.resolutionNote,
      resolvedAt: new Date().toISOString(),
    }).subscribe({
      next: () => {
        this.notificationService.success('Dispute resolved');
        this.selectedDispute.set(null);
        this.loadDisputes();
      },
    });
  }

  getPriorityClass(priority: string): string {
    return priority === 'high' ? 'badge-danger' : priority === 'medium' ? 'badge-warning' : 'badge-info';
  }

  getStatusClass(status: string): string {
    return status === 'open' ? 'badge-warning' : status === 'escalated' ? 'badge-danger' : 'badge-success';
  }
}
