import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-driver-settings',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);

  displayName = this.authService.getCurrentUser()?.displayName || '';
  phone = this.authService.getCurrentUser()?.phoneNumber || '';
  maxDistance = 20;
  notifications = { newJobs: true, earnings: true, promo: false };
  saving = signal(false);

  save(): void {
    this.saving.set(true);
    this.authService.updateProfile({ displayName: this.displayName, phoneNumber: this.phone }).subscribe({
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
