import { Injectable } from '@angular/core';
import { Observable, from, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteStep {
  distance: number;
  duration: number;
  instruction: string;
  polyline: string;
}

export interface RouteResult {
  distance: number;
  duration: number;
  polyline: string;
  steps: RouteStep[];
  waypoints: LatLng[];
}

export interface GeocodingResult {
  displayName: string;
  lat: number;
  lng: number;
  address: {
    road?: string;
    suburb?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

@Injectable({ providedIn: 'root' })
export class MapService {
  private osrmBaseUrl = 'https://router.project-osrm.org';
  private nominatimBaseUrl = 'https://nominatim.openstreetmap.org';
  private graphhopperApiKey = '';

  setGraphhopperKey(key: string): void {
    this.graphhopperApiKey = key;
  }

  getRoute(origin: LatLng, destination: LatLng, waypoints: LatLng[] = []): Observable<RouteResult> {
    const coordinates = [
      `${origin.lng},${origin.lat}`,
      ...waypoints.map((wp) => `${wp.lng},${wp.lat}`),
      `${destination.lng},${destination.lat}`,
    ].join(';');

    const url = `${this.osrmBaseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true`;

    return from(
      fetch(url).then((res) => {
        if (!res.ok) throw new Error('Route fetch failed');
        return res.json();
      })
    ).pipe(
      map((data: any) => {
        const route = data.routes[0];
        return {
          distance: route.distance,
          duration: route.duration,
          polyline: JSON.stringify(route.geometry),
          steps: route.legs[0].steps.map((step: any) => ({
            distance: step.distance,
            duration: step.duration,
            instruction: step.maneuver?.instruction || '',
            polyline: JSON.stringify(step.geometry),
          })),
          waypoints: data.waypoints.map((wp: any) => ({
            lat: wp.location[1],
            lng: wp.location[0],
          })),
        } as RouteResult;
      }),
      catchError(() => {
        return this.getRouteGraphhopper(origin, destination, waypoints);
      })
    );
  }

  private getRouteGraphhopper(origin: LatLng, destination: LatLng, waypoints: LatLng[] = []): Observable<RouteResult> {
    const points = [
      `point=${origin.lat},${origin.lng}`,
      ...waypoints.map((wp) => `point=${wp.lat},${wp.lng}`),
      `point=${destination.lat},${destination.lng}`,
    ].join('&');

    const url = `https://graphhopper.com/api/1/route?${points}&vehicle=car&locale=en&instructions=true&calc_points=true&key=${this.graphhopperApiKey}`;

    return from(
      fetch(url).then((res) => {
        if (!res.ok) throw new Error('GraphHopper route fetch failed');
        return res.json();
      })
    ).pipe(
      map((data: any) => {
        const path = data.paths[0];
        return {
          distance: path.distance,
          duration: path.time / 1000,
          polyline: JSON.stringify(path.points),
          steps: path.instructions.map((inst: any) => ({
            distance: inst.distance,
            duration: inst.time / 1000,
            instruction: inst.text,
            polyline: '',
          })),
          waypoints: [origin, ...waypoints, destination],
        } as RouteResult;
      }),
      catchError(() => of({
        distance: 0,
        duration: 0,
        polyline: '',
        steps: [],
        waypoints: [origin, destination],
      } as RouteResult))
    );
  }

  getETA(origin: LatLng, destination: LatLng): Observable<number> {
    return this.getRoute(origin, destination).pipe(
      map((route) => route.duration)
    );
  }

  geocodeAddress(address: string): Observable<GeocodingResult[]> {
    const url = `${this.nominatimBaseUrl}/search?q=${encodeURIComponent(address)}&format=json&limit=5&addressdetails=1`;

    return from(
      fetch(url, {
        headers: { 'Accept-Language': 'en-ZA,en' },
      }).then((res) => {
        if (!res.ok) throw new Error('Geocoding failed');
        return res.json();
      })
    ).pipe(
      map((data: any[]) =>
        data.map((item) => ({
          displayName: item.display_name,
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          address: {
            road: item.address?.road,
            suburb: item.address?.suburb,
            city: item.address?.city || item.address?.town || item.address?.village,
            state: item.address?.state,
            postcode: item.address?.postcode,
            country: item.address?.country,
          },
        }))
      ),
      catchError(() => of([]))
    );
  }

  reverseGeocode(lat: number, lng: number): Observable<GeocodingResult | null> {
    const url = `${this.nominatimBaseUrl}/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`;

    return from(
      fetch(url, {
        headers: { 'Accept-Language': 'en-ZA,en' },
      }).then((res) => {
        if (!res.ok) throw new Error('Reverse geocoding failed');
        return res.json();
      })
    ).pipe(
      map((data: any) => ({
        displayName: data.display_name,
        lat: parseFloat(data.lat),
        lng: parseFloat(data.lon),
        address: {
          road: data.address?.road,
          suburb: data.address?.suburb,
          city: data.address?.city || data.address?.town || data.address?.village,
          state: data.address?.state,
          postcode: data.address?.postcode,
          country: data.address?.country,
        },
      })),
      catchError(() => of(null))
    );
  }

  getDistanceMatrix(origins: LatLng[], destinations: LatLng[]): Observable<number[][]> {
    const coords = [...origins, ...destinations]
      .map((p) => `${p.lng},${p.lat}`)
      .join(';');

    const url = `${this.osrmBaseUrl}/table/v1/driving/${coords}?sources=${origins.map((_, i) => i).join(';')}&destinations=${origins.map((_, i) => i + origins.length).join(';')}`;

    return from(
      fetch(url).then((res) => {
        if (!res.ok) throw new Error('Distance matrix fetch failed');
        return res.json();
      })
    ).pipe(
      map((data: any) => data.durations as number[][]),
      catchError(() => of([]))
    );
  }

  getDefaultCenter(): LatLng {
    return { lat: -26.2041, lng: 28.0473 };
  }

  getDefaultZoom(): number {
    return 13;
  }
}
