import { Component, Input, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';

@Component({
  selector: 'app-seo-meta',
  standalone: true,
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeoMetaComponent implements OnInit {
  private title = inject(Title);
  private meta = inject(Meta);

  @Input() pageTitle = '';
  @Input() description = '';
  @Input() canonical = '';
  @Input() image = 'https://mthwesigroup.web.app/images/mthwesi_group_icon.JPG';
  @Input() jsonLd: Record<string, unknown> | null = null;
  @Input() type: 'website' | 'article' | 'product' = 'website';

  ngOnInit(): void {
    if (this.pageTitle) this.title.setTitle(this.pageTitle + ' | MthwesiDelivery');
    if (this.description) {
      this.meta.updateTag({ name: 'description', content: this.description });
      this.meta.updateTag({ property: 'og:description', content: this.description });
      this.meta.updateTag({ name: 'twitter:description', content: this.description });
    }
    if (this.canonical) {
      this.meta.updateTag({ property: 'og:url', content: this.canonical });
      const link = document.querySelector('link[rel="canonical"]') || document.createElement('link');
      link.setAttribute('rel', 'canonical');
      link.setAttribute('href', this.canonical);
      document.head.appendChild(link);
    }
    this.meta.updateTag({ property: 'og:title', content: this.pageTitle + ' | MthwesiDelivery' });
    this.meta.updateTag({ property: 'og:image', content: this.image });
    this.meta.updateTag({ property: 'og:type', content: this.type });
    this.meta.updateTag({ name: 'twitter:title', content: this.pageTitle + ' | MthwesiDelivery' });
    this.meta.updateTag({ name: 'twitter:image', content: this.image });
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });

    if (this.jsonLd) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(this.jsonLd);
      script.id = 'seo-jsonld';
      const existing = document.getElementById('seo-jsonld');
      if (existing) existing.remove();
      document.head.appendChild(script);
    }
  }
}
