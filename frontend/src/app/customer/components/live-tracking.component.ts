import { Component, Input, ChangeDetectionStrategy, inject, signal, OnChanges, SimpleChanges } from '@angular/core';
import { MapService, LatLng, RouteResult } from '@app/core/services/map.service';

@Component({
  selector: 'app-live-tracking',
  standalone: true,
  templateUrl: './live-tracking.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LiveTrackingComponent implements OnChanges {
  private mapService = inject(MapService);

  @Input({ required: true }) driverLocation!: LatLng;
  @Input({ required: true }) pickupAddress!: string;
  @Input({ required: true }) dropoffAddress!: string;

  eta = signal('');
  route = signal<RouteResult | null>(null);

  pickupCoords: LatLng = { lat: -26.2041, lng: 28.0473 };
  dropoffCoords: LatLng = { lat: -26.1076, lng: 28.0567 };

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['driverLocation']) {
      this.updateRoute();
    }
  }

  private updateRoute(): void {
    this.mapService.getETA(this.driverLocation, this.dropoffCoords).subscribe((duration) => {
      const minutes = Math.round(duration / 60);
      this.eta.set(`${minutes} min`);
    });

    this.mapService.getRoute(this.driverLocation, this.dropoffCoords).subscribe((route) => {
      this.route.set(route);
    });
  }
}
