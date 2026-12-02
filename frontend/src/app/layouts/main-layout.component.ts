import { Component, OnInit, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { AuthService, AppUser } from '@app/core/services/auth.service';
import { CartService } from '@app/core/services/cart.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, AsyncPipe],
  templateUrl: './main-layout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MainLayoutComponent implements OnInit {
  private authService = inject(AuthService);
  private cartService = inject(CartService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  user = signal<AppUser | null>(null);
  cartCount = this.cartService.itemCount;
  sidebarOpen = signal(true);
  showUserMenu = signal(false);

  navItems = computed(() => {
    const role = this.user()?.role;
    const items: { label: string; route: string; icon: string }[] = [];

    switch (role) {
      case 'customer':
        items.push(
          { label: 'Dashboard', route: '/customer', icon: 'home' },
          { label: 'Order Now', route: '/customer/order', icon: 'shopping-bag' },
          { label: 'My Orders', route: '/customer/orders', icon: 'package' },
          { label: 'Favorites', route: '/customer/favorites', icon: 'heart' },
          { label: 'Cart', route: '/customer/cart', icon: 'shopping-cart' },
          { label: 'Support', route: '/customer/support', icon: 'help-circle' },
          { label: 'Profile', route: '/customer/profile', icon: 'user' },
        );
        break;
      case 'driver':
        items.push(
          { label: 'Dashboard', route: '/driver', icon: 'home' },
          { label: 'Delivery Queue', route: '/driver/queue', icon: 'list' },
          { label: 'Active Deliveries', route: '/driver/active', icon: 'navigation' },
          { label: 'Earnings', route: '/driver/earnings', icon: 'dollar-sign' },
          { label: 'My Vehicle', route: '/driver/vehicle', icon: 'truck' },
          { label: 'Documents', route: '/driver/documents', icon: 'file-text' },
          { label: 'Support', route: '/driver/support', icon: 'help-circle' },
        );
        break;
      case 'merchant':
        items.push(
          { label: 'Dashboard', route: '/merchant', icon: 'home' },
          { label: 'Menu', route: '/merchant/menu', icon: 'book-open' },
          { label: 'Orders', route: '/merchant/orders', icon: 'clipboard-list' },
          { label: 'Analytics', route: '/merchant/analytics', icon: 'bar-chart' },
          { label: 'Promotions', route: '/merchant/promotions', icon: 'percent' },
          { label: 'Staff', route: '/merchant/staff', icon: 'users' },
          { label: 'Settings', route: '/merchant/settings', icon: 'settings' },
        );
        break;
      case 'admin':
        items.push(
          { label: 'Dashboard', route: '/admin', icon: 'home' },
          { label: 'Users', route: '/admin/users', icon: 'users' },
          { label: 'Vendors', route: '/admin/vendors', icon: 'store' },
          { label: 'Orders', route: '/admin/orders', icon: 'clipboard-list' },
          { label: 'Drivers', route: '/admin/drivers', icon: 'truck' },
          { label: 'Payments', route: '/admin/payments', icon: 'credit-card' },
          { label: 'Analytics', route: '/admin/analytics', icon: 'bar-chart' },
          { label: 'Settings', route: '/admin/settings', icon: 'settings' },
        );
        break;
      case 'support':
        items.push(
          { label: 'Dashboard', route: '/support', icon: 'home' },
          { label: 'Tickets', route: '/support/tickets', icon: 'message-square' },
          { label: 'Live Chat', route: '/support/chat', icon: 'message-circle' },
          { label: 'Disputes', route: '/support/disputes', icon: 'alert-triangle' },
          { label: 'Knowledge Base', route: '/support/kb', icon: 'book' },
        );
        break;
    }

    return items;
  });

  ngOnInit(): void {
    this.authService.currentUser$.subscribe((u) => this.user.set(u));
  }

  toggleSidebar(): void {
    this.sidebarOpen.update((v) => !v);
  }

  toggleUserMenu(): void {
    this.showUserMenu.update((v) => !v);
  }

  logout(): void {
    this.authService.logout().subscribe();
  }

  getInitials(): string {
    const u = this.user();
    if (!u?.displayName) return 'U';
    return u.displayName
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }
}
