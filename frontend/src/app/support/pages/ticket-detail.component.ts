import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { SmartReplyService, DialogflowResponse } from '@app/core/services/smart-reply.service';
import { NotificationService } from '@app/core/services/notification.service';
import { AuthService } from '@app/core/services/auth.service';

interface TicketMessage {
  id: string;
  text: string;
  sender: string;
  senderName: string;
  timestamp: number;
}

interface Ticket {
  id: string;
  subject: string;
  customerName: string;
  customerEmail: string;
  customerId: string;
  orderId: string;
  status: string;
  priority: string;
  messages: TicketMessage[];
  createdAt: any;
}

@Component({
  selector: 'app-ticket-detail',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule],
  templateUrl: './ticket-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);
  private smartReplyService = inject(SmartReplyService);
  private notificationService = inject(NotificationService);
  private authService = inject(AuthService);

  ticket = signal<Ticket | null>(null);
  loading = signal(true);
  replyText = '';
  sending = signal(false);

  smartReplies = signal<DialogflowResponse | null>(null);
  loadingSmartReply = signal(false);

  constructor() {
    this.route.params.subscribe((params: Record<string, string>) => {
      this.loadTicket(params['id']);
    });
  }

  private loadTicket(id: string): void {
    this.firestore.docObserver<Ticket>(`tickets/${id}`).subscribe((ticket: Ticket | null) => {
      this.ticket.set(ticket);
      this.loading.set(false);
    });
  }

  sendMessage(): void {
    const ticket = this.ticket();
    if (!ticket || !this.replyText.trim()) return;

    this.sending.set(true);
    const message: TicketMessage = {
      id: `msg_${Date.now()}`,
      text: this.replyText.trim(),
      sender: 'agent',
      senderName: this.authService.getCurrentUser()?.displayName || 'Support Agent',
      timestamp: Date.now(),
    };

    this.firestore.updateDoc<any>(`tickets/${ticket.id}`, {
      messages: [...(ticket.messages || []), message],
      status: 'answered',
      lastMessage: this.replyText.trim(),
    }).subscribe({
      next: () => {
        this.replyText = '';
        this.sending.set(false);
        this.smartReplies.set(null);
      },
      error: () => {
        this.sending.set(false);
        this.notificationService.error('Failed to send message');
      },
    });
  }

  getSmartReplies(): void {
    const ticket = this.ticket();
    if (!ticket) return;

    this.loadingSmartReply.set(true);
    const lastCustomerMsg = [...(ticket.messages || [])].reverse().find((m) => m.sender === 'customer');

    this.smartReplyService.sendMessage({
      text: lastCustomerMsg?.text || ticket.subject,
      languageCode: 'en-ZA',
    }).subscribe({
      next: (response: DialogflowResponse) => {
        this.smartReplies.set(response);
        this.loadingSmartReply.set(false);
      },
      error: () => {
        this.loadingSmartReply.set(false);
      },
    });
  }

  acceptSmartReply(text: string): void {
    this.replyText = text;
  }

  closeTicket(): void {
    const ticket = this.ticket();
    if (!ticket) return;

    this.firestore.updateDoc<any>(`tickets/${ticket.id}`, { status: 'closed' }).subscribe({
      next: () => this.notificationService.success('Ticket closed'),
    });
  }

  escalateTicket(): void {
    const ticket = this.ticket();
    if (!ticket) return;

    this.firestore.updateDoc<any>(`tickets/${ticket.id}`, { priority: 'high', escalatedAt: new Date().toISOString() }).subscribe({
      next: () => this.notificationService.success('Ticket escalated'),
    });
  }

  getPriorityClass(p: string): string {
    return p === 'high' ? 'badge-danger' : p === 'medium' ? 'badge-warning' : 'badge-info';
  }
}
