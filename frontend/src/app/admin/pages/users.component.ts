import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface AppUser {
  id: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  role: string;
  isActive: boolean;
  createdAt: any;
}

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './users.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsersComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  users = signal<AppUser[]>([]);
  loading = signal(true);
  searchQuery = signal('');
  roleFilter = signal('');

  constructor() {
    this.loadUsers();
  }

  private loadUsers(): void {
    this.firestore.getCollection<AppUser>('users', [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((users: AppUser[]) => {
      this.users.set(users);
      this.loading.set(false);
    });
  }

  filteredUsers = () => {
    let list = this.users();
    const query = this.searchQuery().toLowerCase();
    const role = this.roleFilter();
    if (query) list = list.filter((u) => u.displayName?.toLowerCase().includes(query) || u.email?.toLowerCase().includes(query));
    if (role) list = list.filter((u) => u.role === role);
    return list;
  };

  toggleStatus(user: AppUser): void {
    this.firestore.updateDoc<any>(`users/${user.id}`, { isActive: !user.isActive }).subscribe({
      next: () => this.notificationService.success(user.isActive ? 'User suspended' : 'User activated'),
    });
  }
}
