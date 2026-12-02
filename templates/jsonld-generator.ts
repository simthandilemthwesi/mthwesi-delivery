import { environment } from '@env/environment';

export interface BreadcrumbItem {
  label: string;
  url: string;
}

export interface ReviewData {
  itemName: string;
  ratingValue: number;
  reviewBody: string;
}

export interface FAQItem {
  question: string;
  answer: string;
}

export function OrganizationSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'MthwesiDelivery',
    url: environment.siteUrl || 'https://mthwesidelivery.web.app',
    logo: 'https://mthwesigroup.web.app/images/mthwesi_group_icon.JPG',
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+27-67-755-9644',
      contactType: 'customer service',
      availableLanguage: ['English'],
    },
    sameAs: [
      'https://facebook.com/mthwesidelivery',
      'https://instagram.com/mthwesidelivery',
      'https://linkedin.com/company/mthwesidelivery',
      'https://youtube.com/@mthwesidelivery',
      'https://wa.me/27677559644',
    ],
  };
}

export function LocalBusinessSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'MthwesiDelivery',
    image: 'https://mthwesigroup.web.app/images/mthwesi_group_icon.JPG',
    url: environment.siteUrl || 'https://mthwesidelivery.web.app',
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
    priceRange: '$$',
  };
}

export function BreadcrumbListSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.label,
      item: item.url,
    })),
  };
}

export function ServiceSchema(name: string, description: string, providerName: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name,
    description,
    provider: {
      '@type': 'Organization',
      name: providerName,
    },
    areaServed: 'ZA',
  };
}

export function ProductSchema(name: string, description: string, price: number, currency = 'ZAR'): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description,
    offers: {
      '@type': 'Offer',
      price,
      priceCurrency: currency,
      availability: 'https://schema.org/InStock',
    },
  };
}

export function ReviewSchema(itemName: string, ratingValue: number, reviewBody: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Review',
    itemReviewed: {
      '@type': 'Thing',
      name: itemName,
    },
    reviewRating: {
      '@type': 'Rating',
      ratingValue,
    },
    reviewBody,
  };
}

export function ArticleSchema(headline: string, description: string, datePublished: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline,
    description,
    datePublished,
    publisher: {
      '@type': 'Organization',
      name: 'MthwesiDelivery',
    },
  };
}

export function FAQSchema(questions: FAQItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: questions.map((q) => ({
      '@type': 'Question',
      name: q.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: q.answer,
      },
    })),
  };
}
