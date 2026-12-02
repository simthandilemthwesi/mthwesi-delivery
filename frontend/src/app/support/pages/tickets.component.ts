import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe, AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Ticket {
  id: string;
  subject: string;
  customerName: string;
  customerEmail: string;
  orderId: string;
  status: 'open' | 'answered' | 'closed';
  priority: 'low' | 'medium' | 'high';
  assignedTo: string;
  assignedName: string;
  lastMessage: string;
  createdAt: any;
}

@Component({
  selector: 'app-tickets',
  standalone: true,
  imports: [RouterLink, DatePipe, AsyncPipe, FormsModule],
  templateUrl: './tickets.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TicketsComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  tickets = signal<Ticket[]>([]);
  loading = signal(true);
  searchQuery = signal('');
  statusFilter = signal('');

  constructor() {
    this.loadTickets();
  }

  loadTickets(): void {
    const constraints = [];
    const status = this.statusFilter();
    if (status) constraints.push(this.firestore.whereEquals('status', status));
    constraints.push(this.firestore.orderByField('createdAt', 'desc'));

    this.firestore.getCollection<Ticket>('tickets', constraints).subscribe((tickets) => {
      this.tickets.set(tickets);
      this.loading.set(false);
    });
  }

  filteredTickets = () => {
    let list = this.tickets();
    const query = this.searchQuery().toLowerCase();
    if (query) {
      list = list.filter((t) => t.subject?.toLowerCase().includes(query) || t.customerName?.toLowerCase().includes(query) || t.customerEmail?.toLowerCase().includes(query));
    }
    return list;
  };

  assignToMe(ticketId: string): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.updateDoc<any>(`tickets/${ticketId}`, {
      assignedTo: user.uid,
      assignedName: user.displayName || 'Support Agent',
    }).subscribe({
      next: () => {
        this.notificationService.success('Ticket assigned to you');
        this.router.navigate(['/support/ticket', ticketId]);
      },
    });
  }

  getPriorityClass(p: string): string {
    return p === 'high' ? 'badge-danger' : p === 'medium' ? 'badge-warning' : 'badge-info';
  }

  getStatusClass(s: string): string {
    return s === 'open' ? 'badge-warning' : s === 'answered' ? 'badge-info' : 'badge-success';
  }
}
