import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';

interface DeliveryJob {
  id: string;
  pickup: string;
  dropoff: string;
  distance: number;
  pay: number;
  status: string;
}

@Component({
  selector: 'app-driver-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, AsyncPipe],
  templateUrl: './dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriverDashboardComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);

  isOnline = signal(false);
  todayEarnings = signal(0);
  deliveriesToday = signal(0);
  rating = signal(4.8);
  kmDriven = signal(0);
  activeJobs = signal<DeliveryJob[]>([]);
  availableJobs = signal<DeliveryJob[]>([]);
  recentActivity = signal<any[]>([]);
  loading = signal(true);

  constructor() {
    this.loadData();
  }

  private loadData(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<DeliveryJob>('jobs', [
      this.firestore.whereEquals('driverId', user.uid),
      this.firestore.whereEquals('status', 'in_transit'),
    ]).subscribe((jobs) => {
      this.activeJobs.set(jobs);
    });

    this.firestore.getCollection<DeliveryJob>('jobs', [
      this.firestore.whereEquals('status', 'available'),
      this.firestore.limitTo(5),
    ]).subscribe((jobs) => {
      this.availableJobs.set(jobs);
      this.loading.set(false);
    });
  }

  toggleOnline(): void {
    this.isOnline.update((v) => !v);
  }
}
