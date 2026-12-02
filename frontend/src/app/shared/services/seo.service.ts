import { Injectable, inject } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';

export interface BreadcrumbItem {
  label: string;
  url: string;
}

@Injectable({ providedIn: 'root' })
export class SeoService {
  private title = inject(Title);
  private meta = inject(Meta);

  setTitle(pageTitle: string): void {
    this.title.setTitle(pageTitle + ' | MthwesiDelivery');
    this.meta.updateTag({ property: 'og:title', content: pageTitle + ' | MthwesiDelivery' });
    this.meta.updateTag({ name: 'twitter:title', content: pageTitle + ' | MthwesiDelivery' });
  }

  setDescription(description: string): void {
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ name: 'twitter:description', content: description });
  }

  setCanonical(url: string): void {
    this.meta.updateTag({ property: 'og:url', content: url });
    const link = document.querySelector('link[rel="canonical"]') || document.createElement('link');
    link.setAttribute('rel', 'canonical');
    link.setAttribute('href', url);
    document.head.appendChild(link);
  }

  setJsonLd(schema: Record<string, unknown>): void {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema);
    script.id = 'seo-jsonld';
    const existing = document.getElementById('seo-jsonld');
    if (existing) existing.remove();
    document.head.appendChild(script);
  }

  setBreadcrumb(items: BreadcrumbItem[]): void {
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.label,
        item: item.url,
      })),
    };
    this.setJsonLd(schema);
  }

  getLocalBusinessSchema(): Record<string, unknown> {
    return {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: 'MthwesiDelivery',
      image: 'https://mthwesigroup.web.app/images/mthwesi_group_icon.JPG',
      url: 'https://mthwesidelivery.web.app',
      telephone: '+27-67-755-9644',
      email: 'info@mthwesidelivery.co.za',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '6410 Petrus Street, Thembalethu',
        addressLocality: 'George',
        postalCode: '6529',
        addressCountry: 'ZA',
      },
      openingHours: 'Mo-Su 07:00-22:00',
      sameAs: [
        'https://facebook.com/mthwesidelivery',
        'https://instagram.com/mthwesidelivery',
        'https://linkedin.com/company/mthwesidelivery',
        'https://youtube.com/@mthwesidelivery',
        'https://wa.me/27677559644',
      ],
    };
  }
}
