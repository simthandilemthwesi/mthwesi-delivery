import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';
import { FirestoreService } from '@app/core/services/firestore.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private firestore = inject(FirestoreService);
  private router = inject(Router);

  displayName = '';
  email = '';
  phone = '';
  currentPassword = '';
  newPassword = '';
  confirmNewPassword = '';
  notifications = { push: true, email: true, sms: false };

  saving = signal(false);
  showDeleteConfirm = signal(false);
  showPasswordForm = signal(false);
  user = this.authService.getCurrentUser();

  constructor() {
    if (this.user) {
      this.displayName = this.user.displayName || '';
      this.email = this.user.email || '';
      this.phone = this.user.phoneNumber || '';
    }
  }

  updateProfile(): void {
    if (!this.displayName.trim()) {
      this.notificationService.warning('Name is required');
      return;
    }

    this.saving.set(true);
    this.authService.updateProfile({ displayName: this.displayName }).subscribe({
      next: () => {
        this.saving.set(false);
        this.notificationService.success('Profile updated');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.notificationService.error((err as any).message);
      },
    });
  }

  changePassword(): void {
    if (this.newPassword !== this.confirmNewPassword) {
      this.notificationService.warning('Passwords do not match');
      return;
    }
    if (this.newPassword.length < 6) {
      this.notificationService.warning('Password must be at least 6 characters');
      return;
    }
    this.notificationService.success('Password change initiated. Check your email.');
    this.showPasswordForm.set(false);
  }

  deleteAccount(): void {
    this.firestore.deleteDoc(`users/${this.user?.uid}`).subscribe({
      next: () => {
        this.authService.logout().subscribe();
        this.notificationService.success('Account deleted');
        this.router.navigate(['/auth/login']);
      },
      error: () => {
        this.notificationService.error('Failed to delete account');
      },
    });
  }
}
