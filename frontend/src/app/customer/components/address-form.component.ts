import { Component, Output, EventEmitter, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MapService, LatLng } from '@app/core/services/map.service';
import { AuthService } from '@app/core/services/auth.service';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-address-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './address-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressFormComponent {
  private mapService = inject(MapService);
  private authService = inject(AuthService);
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  label = 'Home';
  street = '';
  city = '';
  province = '';
  postalCode = '';
  coordinates: LatLng = { lat: -26.2041, lng: 28.0473 };
  saveAsDefault = false;
  saving = signal(false);
  showMapPicker = signal(false);

  onSearchAddress(query: string): void {
    if (query.length < 5) return;
    this.mapService.geocodeAddress(query).subscribe((results) => {
      if (results.length > 0) {
        this.street = results[0].address.road || '';
        this.city = results[0].address.city || '';
        this.province = results[0].address.state || '';
        this.postalCode = results[0].address.postcode || '';
        this.coordinates = { lat: results[0].lat, lng: results[0].lng };
      }
    });
  }

  onMapClick(lat: number, lng: number): void {
    this.coordinates = { lat, lng };
    this.mapService.reverseGeocode(lat, lng).subscribe((result) => {
      if (result) {
        this.street = result.address.road || '';
        this.city = result.address.city || '';
        this.province = result.address.state || '';
        this.postalCode = result.address.postcode || '';
      }
    });
    this.showMapPicker.set(false);
  }

  save(): void {
    if (!this.street.trim() || !this.city.trim()) {
      this.notificationService.warning('Please fill in required fields');
      return;
    }

    this.saving.set(true);
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.saving.set(false);
      return;
    }

    this.firestore.addDoc<any>(`users/${user.uid}/addresses`, {
      label: this.label,
      street: this.street,
      city: this.city,
      province: this.province,
      postalCode: this.postalCode,
      coordinates: this.coordinates,
      isDefault: this.saveAsDefault,
    }).subscribe({
      next: () => {
        this.saving.set(false);
        this.notificationService.success('Address saved!');
        this.saved.emit();
      },
      error: () => {
        this.saving.set(false);
        this.notificationService.error('Failed to save address');
      },
    });
  }
}
