import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './profile.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileComponent {
  private authService = inject(AuthService);

  user = signal(this.authService.getCurrentUser());

  vehicleInfo = {
    type: 'Sedan',
    licensePlate: 'CA 123-456',
    color: 'White',
    model: 'Toyota Corolla 2020',
  };

  stats = {
    completedDeliveries: 342,
    rating: 4.8,
    totalKm: 5420,
    memberSince: 'January 2025',
  };
}
