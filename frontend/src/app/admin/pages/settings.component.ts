import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-admin-settings',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSettingsComponent {
  private notificationService = inject(NotificationService);

  settings = {
    platformName: 'MthwesiDelivery',
    supportEmail: 'support@mthwesidelivery.co.za',
    supportPhone: '+27 11 234 5678',
    commissionRate: 15,
    minPayout: 100,
    maxDeliveryRadius: 30,
    currency: 'ZAR',
    timezone: 'Africa/Johannesburg',
    maintenanceMode: false,
    newRegistrations: true,
  };

  saving = signal(false);

  save(): void {
    this.saving.set(true);
    setTimeout(() => {
      this.saving.set(false);
      this.notificationService.success('Settings saved');
    }, 1000);
  }
}
