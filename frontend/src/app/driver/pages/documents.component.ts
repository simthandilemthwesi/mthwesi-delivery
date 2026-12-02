import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface Document {
  id: string;
  name: string;
  status: 'approved' | 'rejected' | 'pending' | 'not_uploaded';
  url?: string;
  rejectionReason?: string;
}

@Component({
  selector: 'app-documents',
  standalone: true,
  imports: [RouterLink, AsyncPipe],
  templateUrl: './documents.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);

  documents = signal<Document[]>([
    { id: 'license', name: "Driver's License", status: 'not_uploaded' },
    { id: 'vehicle_reg', name: 'Vehicle Registration', status: 'not_uploaded' },
    { id: 'proof_of_address', name: 'Proof of Address', status: 'not_uploaded' },
    { id: 'id_document', name: 'ID Document', status: 'not_uploaded' },
  ]);
  uploading = signal(false);

  constructor() {
    this.loadDocuments();
  }

  private loadDocuments(): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.getCollection<Document>(`drivers/${user.uid}/documents`).subscribe((docs) => {
      if (docs.length > 0) {
        this.documents.set(docs);
      }
    });
  }

  uploadDocument(docId: string): void {
    this.uploading.set(true);
    // In production, this would trigger file-upload component
    setTimeout(() => {
      this.uploading.set(false);
      this.notificationService.success('Document uploaded. Pending review.');
    }, 1000);
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      approved: 'badge-success',
      rejected: 'badge-danger',
      pending: 'badge-warning',
      not_uploaded: 'badge-info',
    };
    return map[status] || 'badge-info';
  }
}
