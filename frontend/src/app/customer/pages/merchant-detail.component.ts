import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CurrencyPipe, AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { CartService, CartItem } from '@app/core/services/cart.service';
import { MenuItemComponent } from '@app/customer/components/menu-item.component';

interface Merchant {
  id: string;
  name: string;
  image: string;
  banner: string;
  description: string;
  rating: number;
  deliveryTime: string;
  deliveryFee: number;
  type: string;
  categories: string[];
  isOpen: boolean;
}

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  dietaryTags: string[];
  isAvailable: boolean;
  options?: { name: string; choices: { name: string; price: number }[] }[];
}

@Component({
  selector: 'app-merchant-detail',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, AsyncPipe, FormsModule, MenuItemComponent],
  templateUrl: './merchant-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantDetailComponent {
  private route = inject(ActivatedRoute);
  private firestore = inject(FirestoreService);
  private cartService = inject(CartService);

  merchant = signal<Merchant | null>(null);
  menuItems = signal<MenuItem[]>([]);
  loading = signal(true);
  searchQuery = signal('');
  selectedCategory = signal('');

  cartItems = this.cartService.items;
  cartTotal = this.cartService.total;

  constructor() {
    this.route.params.subscribe((params) => {
      this.loadMerchant(params['id']);
    });
  }

  private loadMerchant(id: string): void {
    this.firestore.getDoc<Merchant>(`merchants/${id}`).subscribe((merchant) => {
      this.merchant.set(merchant);
      if (merchant) {
        this.loadMenu(id);
      } else {
        this.loading.set(false);
      }
    });
  }

  private loadMenu(merchantId: string): void {
    this.firestore.getCollection<MenuItem>(`merchants/${merchantId}/menu`, [
      this.firestore.whereEquals('isAvailable', true),
    ]).subscribe((items) => {
      this.menuItems.set(items);
      this.loading.set(false);
    });
  }

  categories = computed(() => {
    const items = this.menuItems();
    return [...new Set(items.map((i) => i.category).filter(Boolean))];
  });

  filteredItems = computed(() => {
    let items = this.menuItems();
    const query = this.searchQuery().toLowerCase();
    if (query) {
      items = items.filter((i) => i.name.toLowerCase().includes(query) || i.description?.toLowerCase().includes(query));
    }
    const category = this.selectedCategory();
    if (category) {
      items = items.filter((i) => i.category === category);
    }
    return items;
  });

  groupedItems = computed(() => {
    const items = this.filteredItems();
    const groups: Record<string, MenuItem[]> = {};
    items.forEach((item) => {
      const cat = item.category || 'Other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  });

  onAddToCart(item: MenuItem, quantity: number = 1): void {
    const merchant = this.merchant();
    if (!merchant) return;

    const cartItem: CartItem = {
      id: item.id,
      name: item.name,
      price: item.price,
      quantity,
      image: item.image,
      vendorId: merchant.id,
      vendorName: merchant.name,
      vendorType: merchant.type as 'restaurant' | 'grocery' | 'retail',
    };

    this.cartService.addItem(cartItem);
  }

  getItemQuantity(itemId: string): number {
    const found = this.cartItems().find((i) => i.id === itemId);
    return found?.quantity || 0;
  }
}
