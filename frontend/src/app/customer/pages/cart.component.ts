import { Component, ChangeDetectionStrategy, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CartService } from '@app/core/services/cart.service';
import { NotificationService } from '@app/core/services/notification.service';
import { CartItemComponent } from '@app/customer/components/cart-item.component';

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, FormsModule, CartItemComponent],
  templateUrl: './cart.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartComponent {
  cartService = inject(CartService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  couponCode = '';
  applyingCoupon = false;

  vendorGroups = computed(() => {
    const items = this.cartService.items();
    const groups: Record<string, typeof items> = {};
    items.forEach((item) => {
      if (!groups[item.vendorId]) {
        groups[item.vendorId] = [];
      }
      groups[item.vendorId].push(item);
    });
    return groups;
  });

  vendorIds = computed(() => Object.keys(this.vendorGroups()));

  applyCoupon(): void {
    if (!this.couponCode.trim()) return;
    this.applyingCoupon = true;

    // Mock coupon validation — in production, validate against Firestore
    const code = this.couponCode.trim().toUpperCase();
    if (code === 'WELCOME20') {
      this.cartService.applyCoupon({
        code,
        discountType: 'percentage',
        discountValue: 20,
        maxDiscount: 50,
        minOrderValue: 100,
      });
      this.notificationService.success('Coupon applied!');
    } else if (code === 'FREERETAIL') {
      this.cartService.setDeliveryFee(0);
      this.notificationService.success('Free delivery applied!');
    } else {
      this.notificationService.error('Invalid coupon code');
    }
    this.applyingCoupon = false;
  }

  removeCoupon(): void {
    this.cartService.removeCoupon();
  }

  checkout(): void {
    if (this.cartService.items().length === 0) {
      this.notificationService.warning('Your cart is empty');
      return;
    }
    this.router.navigate(['/customer/checkout']);
  }
}
