import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Driver {
  id: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  vehicleType: string;
  licensePlate: string;
  status: string;
  rating: number;
  earnings: number;
  documentsStatus: string;
  isActive: boolean;
}

@Component({
  selector: 'app-admin-drivers',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './drivers.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDriversComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  drivers = signal<Driver[]>([]);
  loading = signal(true);
  searchQuery = signal('');
  statusFilter = signal('');

  constructor() {
    this.loadDrivers();
  }

  loadDrivers(): void {
    this.firestore.getCollection<Driver>('users', [
      this.firestore.whereEquals('role', 'driver'),
    ]).subscribe((drivers: Driver[]) => {
      this.drivers.set(drivers);
      this.loading.set(false);
    });
  }

  filteredDrivers = () => {
    let list = this.drivers();
    const query = this.searchQuery().toLowerCase();
    const status = this.statusFilter();

    if (query) {
      list = list.filter((d) => d.displayName?.toLowerCase().includes(query) || d.email?.toLowerCase().includes(query) || d.phoneNumber?.includes(query));
    }
    if (status) {
      list = list.filter((d) => d.status === status);
    }
    return list;
  };

  toggleDriverStatus(driver: Driver): void {
    this.firestore.updateDoc<any>(`users/${driver.id}`, { isActive: !driver.isActive }).subscribe({
      next: () => {
        this.notificationService.success(driver.isActive ? 'Driver suspended' : 'Driver activated');
      },
    });
  }

  viewDriver(id: string): void {
    this.router.navigate(['/admin/drivers', id]);
  }
}
