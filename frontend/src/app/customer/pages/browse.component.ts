import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { MerchantCardComponent } from '@app/customer/components/merchant-card.component';

interface Merchant {
  id: string;
  name: string;
  image: string;
  type: string;
  rating: number;
  deliveryTime: string;
  deliveryFee: number;
  isOpen: boolean;
  categories: string[];
  priceRange: number;
}

@Component({
  selector: 'app-browse',
  standalone: true,
  imports: [RouterLink, AsyncPipe, MerchantCardComponent],
  templateUrl: './browse.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowseComponent {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private firestore = inject(FirestoreService);

  type = signal('');
  searchQuery = signal('');
  selectedCategory = signal('');
  sortBy = signal('rating');
  viewMode = signal<'grid' | 'list'>('grid');
  loading = signal(true);

  merchants = signal<Merchant[]>([]);
  categories = signal<string[]>([]);

  constructor() {
    this.route.params.subscribe((params) => {
      this.type.set(params['type']);
      this.loadMerchants();
    });
  }

  private loadMerchants(): void {
    this.loading.set(true);
    const type = this.type();

    if (type && type !== 'all') {
      this.firestore.getCollection<Merchant>('merchants', [
        this.firestore.whereEquals('type', type),
        this.firestore.whereEquals('isOpen', true),
      ]).subscribe((merchants) => {
        this.merchants.set(merchants);
        this.extractCategories(merchants);
        this.loading.set(false);
      });
    } else {
      this.firestore.getCollection<Merchant>('merchants', [
        this.firestore.whereEquals('isOpen', true),
      ]).subscribe((merchants) => {
        this.merchants.set(merchants);
        this.extractCategories(merchants);
        this.loading.set(false);
      });
    }
  }

  private extractCategories(merchants: Merchant[]): void {
    const cats = new Set<string>();
    merchants.forEach((m) => m.categories?.forEach((c) => cats.add(c)));
    this.categories.set(Array.from(cats));
  }

  filteredMerchants = computed(() => {
    let list = this.merchants();
    const query = this.searchQuery().toLowerCase();
    const category = this.selectedCategory();

    if (query) {
      list = list.filter((m) => m.name.toLowerCase().includes(query));
    }

    if (category) {
      list = list.filter((m) => m.categories?.includes(category));
    }

    const sort = this.sortBy();
    if (sort === 'rating') {
      list = [...list].sort((a, b) => b.rating - a.rating);
    } else if (sort === 'delivery_fee') {
      list = [...list].sort((a, b) => a.deliveryFee - b.deliveryFee);
    } else if (sort === 'delivery_time') {
      list = [...list].sort((a, b) => a.deliveryTime.localeCompare(b.deliveryTime));
    }

    return list;
  });
}
