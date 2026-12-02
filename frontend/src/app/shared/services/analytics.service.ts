import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';

declare const gtag: ((...args: unknown[]) => void) | undefined;
declare const fbq: ((...args: unknown[]) => void) | undefined;

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private http = inject(HttpClient);

  private marketingEndpoint = 'https://mthwesidelivery.web.app/api/events';

  constructor() {
    this.parseUtmParams();
  }

  trackPageView(pageTitle: string, pagePath: string): void {
    if (typeof gtag !== 'undefined') {
      gtag('event', 'page_view', {
        page_title: pageTitle,
        page_path: pagePath,
        page_location: window.location.href,
      });
    }
  }

  trackEvent(eventName: string, eventParams: Record<string, unknown> = {}): void {
    if (typeof gtag !== 'undefined') {
      gtag('event', eventName, eventParams);
    }
  }

  trackPixelEvent(eventName: string, eventData: Record<string, unknown> = {}): void {
    if (typeof fbq !== 'undefined') {
      fbq('track', eventName, eventData);
    }
  }

  sendToMarketingEndpoint(eventData: Record<string, unknown>): void {
    const payload = {
      ...eventData,
      timestamp: new Date().toISOString(),
      url: window.location.href,
      user_agent: navigator.userAgent,
    };
    this.http.post(this.marketingEndpoint, payload).subscribe({
      error: () => console.warn('Marketing endpoint unavailable'),
    });
  }

  trackConversion(type: string, value: number, orderId: string): void {
    const eventData = { value, currency: 'ZAR', transaction_id: orderId };

    if (typeof gtag !== 'undefined') {
      gtag('event', 'conversion', {
        send_to: 'G-XXXXXXXXXX',
        ...eventData,
      });
    }

    if (typeof fbq !== 'undefined') {
      fbq('track', type === 'purchase' ? 'Purchase' : 'Lead', eventData);
    }

    this.sendToMarketingEndpoint({
      event: 'conversion',
      conversion_type: type,
      value,
      order_id: orderId,
      currency: 'ZAR',
    });
  }

  private parseUtmParams(): void {
    const params = new URLSearchParams(window.location.search);
    const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
    const utmData: Record<string, string> = {};

    for (const key of utmKeys) {
      const value = params.get(key);
      if (value) {
        utmData[key] = value;
        sessionStorage.getItem(`mthwesi_${key}`);
      }
    }

    if (Object.keys(utmData).length > 0) {
      sessionStorage.setItem('mthwesi_utm', JSON.stringify(utmData));
      this.sendToMarketingEndpoint({ event: 'utm_visit', ...utmData });
    }
  }
}
