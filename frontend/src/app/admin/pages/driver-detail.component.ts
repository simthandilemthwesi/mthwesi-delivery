import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe, AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface DriverDetail {
  id: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  photoURL: string;
  vehicleType: string;
  licensePlate: string;
  vehicleColor: string;
  vehicleModel: string;
  status: string;
  rating: number;
  earnings: number;
  totalDeliveries: number;
  isActive: boolean;
  createdAt: any;
}

interface Document {
  id: string;
  name: string;
  status: string;
  url?: string;
}

@Component({
  selector: 'app-admin-driver-detail',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, AsyncPipe],
  templateUrl: './driver-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDriverDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  driver = signal<DriverDetail | null>(null);
  documents = signal<Document[]>([]);
  deliveryHistory = signal<any[]>([]);
  loading = signal(true);

  constructor() {
    this.route.params.subscribe((params: Record<string, string>) => {
      this.loadDriver(params['id']);
    });
  }

  private loadDriver(id: string): void {
    this.firestore.getDoc<DriverDetail>(`users/${id}`).subscribe((driver: DriverDetail | null) => {
      this.driver.set(driver);

      this.firestore.getCollection<Document>(`drivers/${id}/documents`).subscribe((docs: Document[]) => {
        this.documents.set(docs);
      });

      this.firestore.getCollection<any>('orders', [
        this.firestore.whereEquals('driverId', id),
        this.firestore.orderByField('createdAt', 'desc'),
        this.firestore.limitTo(20),
      ]).subscribe((orders: unknown[]) => {
        this.deliveryHistory.set(orders);
        this.loading.set(false);
      });
    });
  }

  approveDocument(docId: string): void {
    this.updateDocumentStatus(docId, 'approved', 'Document approved');
  }

  rejectDocument(docId: string): void {
    this.updateDocumentStatus(docId, 'rejected', 'Document rejected');
  }

  private updateDocumentStatus(docId: string, status: string, message: string): void {
    const driver = this.driver();
    if (!driver) return;

    this.firestore.updateDoc<any>(`drivers/${driver.id}/documents/${docId}`, { status }).subscribe({
      next: () => this.notificationService.success(message),
    });
  }

  toggleDriverStatus(): void {
    const driver = this.driver();
    if (!driver) return;

    this.firestore.updateDoc<any>(`users/${driver.id}`, { isActive: !driver.isActive }).subscribe({
      next: () => {
        this.notificationService.success(driver.isActive ? 'Driver suspended' : 'Driver activated');
        this.loadDriver(driver.id);
      },
    });
  }
}
