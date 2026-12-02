import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { AsyncPipe, CurrencyPipe } from '@angular/common';
import { FirestoreService } from '@app/core/services/firestore.service';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  isAvailable: boolean;
  stockCount: number;
  prepTime: number;
}

@Component({
  selector: 'app-menu',
  standalone: true,
  imports: [RouterLink, AsyncPipe, CurrencyPipe],
  templateUrl: './menu.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuComponent {
  private firestore = inject(FirestoreService);
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  menuItems = signal<MenuItem[]>([]);
  categories = signal<string[]>([]);
  loading = signal(true);
  selectedCategory = signal('');

  constructor() {
    this.loadMenu();
  }

  private loadMenu(): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.loading.set(false);
      return;
    }

    this.firestore.getCollection<MenuItem>(`merchants/${user.uid}/menu`, [
      this.firestore.orderByField('category', 'asc'),
    ]).subscribe((items) => {
      this.menuItems.set(items);
      this.categories.set([...new Set(items.map((i) => i.category).filter(Boolean))]);
      this.loading.set(false);
    });
  }

  filteredItems = () => {
    const cat = this.selectedCategory();
    if (!cat) return this.menuItems();
    return this.menuItems().filter((i) => i.category === cat);
  };

  toggleAvailability(item: MenuItem): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.updateDoc<MenuItem>(`merchants/${user.uid}/menu/${item.id}`, {
      isAvailable: !item.isAvailable,
    } as any).subscribe({
      next: () => {
        this.notificationService.success(item.isAvailable ? 'Item deactivated' : 'Item activated');
      },
    });
  }

  deleteItem(itemId: string): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    if (!confirm('Delete this item?')) return;

    this.firestore.deleteDoc(`merchants/${user.uid}/menu/${itemId}`).subscribe({
      next: () => {
        this.notificationService.success('Item deleted');
        this.loadMenu();
      },
    });
  }

  editItem(itemId: string): void {
    this.router.navigate(['/merchant/edit-item', itemId]);
  }
}
