import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { FirestoreService } from '@app/core/services/firestore.service';

@Component({
  selector: 'app-merchant-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantSettingsComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private firestore = inject(FirestoreService);

  storeName = '';
  storeDescription = '';
  storePhone = '';
  storeEmail = '';
  openingTime = '08:00';
  closingTime = '20:00';
  deliveryRadius = 15;
  isOpen = true;
  saving = signal(false);

  user = this.authService.getCurrentUser();

  constructor() {
    this.loadSettings();
  }

  private loadSettings(): void {
    const user = this.user;
    if (!user) return;

    this.firestore.getDoc<Record<string, unknown>>(`merchants/${user.uid}`).subscribe((merchant: Record<string, unknown> | null) => {
      if (merchant) {
        this.storeName = merchant.name || '';
        this.storeDescription = merchant.description || '';
        this.storePhone = merchant.phone || '';
        this.storeEmail = merchant.email || '';
        this.openingTime = merchant.openingTime || '08:00';
        this.closingTime = merchant.closingTime || '20:00';
        this.deliveryRadius = merchant.deliveryRadius || 15;
        this.isOpen = merchant.isOpen ?? true;
      }
    });
  }

  save(): void {
    this.saving.set(true);
    const user = this.user;
    if (!user) return;

    this.firestore.updateDoc<any>(`merchants/${user.uid}`, {
      name: this.storeName,
      description: this.storeDescription,
      phone: this.storePhone,
      email: this.storeEmail,
      openingTime: this.openingTime,
      closingTime: this.closingTime,
      deliveryRadius: this.deliveryRadius,
      isOpen: this.isOpen,
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.notificationService.success('Settings saved');
      },
      error: () => {
        this.saving.set(false);
        this.notificationService.error('Failed to save settings');
      },
    });
  }
}
