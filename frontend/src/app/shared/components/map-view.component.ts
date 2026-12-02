import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit, ChangeDetectionStrategy, inject, NgZone } from '@angular/core';
import * as L from 'leaflet';

export interface MapMarker {
  lat: number;
  lng: number;
  label?: string;
  icon?: 'pickup' | 'dropoff' | 'driver' | 'vendor';
}

export interface MapRoute {
  polyline: string;
  color?: string;
}

@Component({
  selector: 'app-map-view',
  standalone: true,
  template: `
    <div class="relative w-full h-full min-h-[300px] rounded-xl overflow-hidden border border-surface-200">
      <div #mapContainer class="w-full h-full min-h-[300px]"></div>
      @if (!loaded) {
        <div class="absolute inset-0 flex items-center justify-center bg-surface-50">
          <div class="flex flex-col items-center gap-3">
            <div class="w-8 h-8 border-4 border-brand-900 border-t-transparent rounded-full animate-spin"></div>
            <p class="text-sm text-surface-400">Loading map...</p>
          </div>
        </div>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapViewComponent implements AfterViewInit, OnDestroy {
  private ngZone = inject(NgZone);

  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLElement>;

  @Input() center: { lat: number; lng: number } = { lat: -26.2041, lng: 28.0473 };
  @Input() zoom = 13;
  @Input() markers: MapMarker[] = [];
  @Input() route: MapRoute | null = null;
  @Input() height = '400px';
  @Output() mapClick = new EventEmitter<{ lat: number; lng: number }>();

  map: L.Map | null = null;
  loaded = false;

  private markerLayer = L.layerGroup();
  private routeLayer = L.layerGroup();

  ngAfterViewInit(): void {
    this.initMap();
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private initMap(): void {
    const container = this.mapContainer.nativeElement;
    if (!container) return;

    this.ngZone.runOutsideAngular(() => {
      this.map = L.map(container, {
        center: [this.center.lat, this.center.lng],
        zoom: this.zoom,
        zoomControl: true,
        attributionControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(this.map);

      this.map.on('click', (e: L.LeafletMouseEvent) => {
        this.ngZone.run(() => {
          this.mapClick.emit({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
      });

      this.markerLayer.addTo(this.map);
      this.routeLayer.addTo(this.map);

      this.updateMarkers();
      this.updateRoute();
      this.loaded = true;
    });
  }

  private updateMarkers(): void {
    this.markerLayer.clearLayers();
    for (const marker of this.markers) {
      const icon = this.getMarkerIcon(marker.icon);
      const m = L.marker([marker.lat, marker.lng], { icon }).bindTooltip(marker.label || '', {
        permanent: false,
        direction: 'top',
      });
      this.markerLayer.addLayer(m);
    }
  }

  private getMarkerIcon(type?: MapMarker['icon']): L.DivIcon {
    const colors: Record<string, string> = {
      pickup: '#22c55e',
      dropoff: '#ef4444',
      driver: '#3b82f6',
      vendor: '#f59e0b',
    };
    const color = colors[type || ''] || '#6366f1';
    return L.divIcon({
      className: 'custom-marker',
      html: `<div style="width: 16px; height: 16px; background: ${color}; border: 3px solid white; border-radius: 50%; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });
  }

  private updateRoute(): void {
    this.routeLayer.clearLayers();
    if (!this.route?.polyline) return;

    try {
      const geometry = JSON.parse(this.route.polyline);
      const coords = geometry.coordinates?.map((c: number[]) => [c[1], c[0]] as [number, number]) || [];
      const polyline = L.polyline(coords, {
        color: this.route.color || '#6366f1',
        weight: 4,
        opacity: 0.8,
      });
      this.routeLayer.addLayer(polyline);
      this.map?.fitBounds(polyline.getBounds().pad(0.1));
    } catch {
      // Invalid polyline data
    }
  }
}
