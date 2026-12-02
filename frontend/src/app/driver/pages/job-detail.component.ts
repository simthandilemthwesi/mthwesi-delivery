import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Job {
  id: string;
  pickup: string;
  dropoff: string;
  pickupCoords: { lat: number; lng: number };
  dropoffCoords: { lat: number; lng: number };
  distance: number;
  pay: number;
  status: string;
  customerName: string;
  customerPhone: string;
  items: { name: string; quantity: number }[];
  notes: string;
}

@Component({
  selector: 'app-job-detail',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe],
  templateUrl: './job-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JobDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  job = signal<Job | null>(null);
  loading = signal(true);
  completing = signal(false);
  showIssueForm = signal(false);
  issueDescription = '';

  constructor() {
    this.route.params.subscribe((params) => {
      this.loadJob(params['id']);
    });
  }

  private loadJob(id: string): void {
    this.firestore.getDoc<Job>(`jobs/${id}`).subscribe((job) => {
      this.job.set(job);
      this.loading.set(false);
    });
  }

  completeDelivery(): void {
    this.completing.set(true);
    const job = this.job();
    if (!job) return;

    this.firestore.updateDoc<Job>(`jobs/${job.id}`, {
      status: 'completed',
      completedAt: new Date().toISOString(),
    } as any).subscribe({
      next: () => {
        this.completing.set(false);
        this.notificationService.success('Delivery completed!');
        this.router.navigate(['/driver/jobs']);
      },
      error: () => {
        this.completing.set(false);
        this.notificationService.error('Failed to complete delivery');
      },
    });
  }

  reportIssue(): void {
    if (!this.issueDescription.trim()) {
      this.notificationService.warning('Please describe the issue');
      return;
    }
    const job = this.job();
    if (!job) return;

    this.firestore.updateDoc<any>(`jobs/${job.id}`, {
      issueReported: true,
      issueDescription: this.issueDescription,
      issueReportedAt: new Date().toISOString(),
    }).subscribe({
      next: () => {
        this.notificationService.success('Issue reported');
        this.showIssueForm.set(false);
      },
    });
  }
}
