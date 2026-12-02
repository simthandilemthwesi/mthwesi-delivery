import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface Ticket {
  id: string;
  subject: string;
  customerName: string;
  status: 'open' | 'answered' | 'closed';
  priority: 'low' | 'medium' | 'high';
  assignedTo: string;
  createdAt: any;
  lastMessage: string;
}

@Component({
  selector: 'app-support-dashboard',
  standalone: true,
  imports: [RouterLink, AsyncPipe, DatePipe],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupportDashboardComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  openTicketsCount = signal(0);
  avgResponseTime = signal('2.5 min');
  satisfactionRating = signal(4.6);
  ticketQueue = signal<Ticket[]>([]);
  myTickets = signal<Ticket[]>([]);
  loading = signal(true);

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    const user = this.authService.getCurrentUser();

    this.firestore.getCollection<Ticket>('tickets', [
      this.firestore.whereEquals('status', 'open'),
    ]).subscribe((tickets: Ticket[]) => {
      this.ticketQueue.set(tickets);
      this.openTicketsCount.set(tickets.length);
      this.loading.set(false);
    });

    if (user) {
      this.firestore.getCollection<Ticket>('tickets', [
        this.firestore.whereEquals('assignedTo', user.uid),
        this.firestore.whereEquals('status', 'open'),
      ]).subscribe((tickets: Ticket[]) => {
        this.myTickets.set(tickets);
      });
    }
  }
}
