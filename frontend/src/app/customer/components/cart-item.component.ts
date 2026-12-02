import { Component, Input, ChangeDetectionStrategy, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { CartService, CartItem } from '@app/core/services/cart.service';

@Component({
  selector: 'app-cart-item',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './cart-item.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartItemComponent {
  private cartService = inject(CartService);

  @Input({ required: true }) item!: CartItem;

  updateQuantity(change: number): void {
    const newQty = this.item.quantity + change;
    this.cartService.updateQuantity(this.item.id, newQty);
  }

  remove(): void {
    this.cartService.removeItem(this.item.id);
  }
}
