import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Job {
  id: string;
  pickup: string;
  dropoff: string;
  distance: number;
  pay: number;
  vehicleType: string;
  status: 'available' | 'accepted' | 'in_transit' | 'completed' | 'cancelled';
  customerName: string;
}

@Component({
  selector: 'app-jobs',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './jobs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobsComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  jobs = signal<Job[]>([]);
  loading = signal(true);
  activeTab = signal<'available' | 'active' | 'completed'>('available');

  constructor() {
    this.loadJobs();
  }

  private loadJobs(): void {
    if (this.activeTab() === 'available') {
      this.firestore.getCollection<Job>('jobs', [
        this.firestore.whereEquals('status', 'available'),
        this.firestore.orderByField('createdAt', 'desc'),
      ]).subscribe((jobs) => {
        this.jobs.set(jobs);
        this.loading.set(false);
      });
    } else {
      const user = this.authService.getCurrentUser();
      if (!user) return;

      const statusFilter = this.activeTab() === 'active' ? 'in_transit' : 'completed';
      this.firestore.getCollection<Job>('jobs', [
        this.firestore.whereEquals('driverId', user.uid),
        this.firestore.whereEquals('status', statusFilter),
        this.firestore.orderByField('createdAt', 'desc'),
      ]).subscribe((jobs) => {
        this.jobs.set(jobs);
        this.loading.set(false);
      });
    }
  }

  acceptJob(jobId: string): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.updateDoc<Job>(`jobs/${jobId}`, {
      driverId: user.uid,
      driverName: user.displayName || '',
      status: 'in_transit',
    } as any).subscribe({
      next: () => {
        this.notificationService.success('Job accepted!');
        this.router.navigate(['/driver/job', jobId]);
      },
      error: () => {
        this.notificationService.error('Failed to accept job');
      },
    });
  }

  switchTab(tab: 'available' | 'active' | 'completed'): void {
    this.activeTab.set(tab);
    this.loading.set(true);
    this.loadJobs();
  }
}
