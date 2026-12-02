import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CurrencyPipe, AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CartService } from '@app/core/services/cart.service';
import { PaymentService } from '@app/core/services/payment.service';
import { AuthService } from '@app/core/services/auth.service';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';
import { AddressFormComponent } from '@app/customer/components/address-form.component';

interface Address {
  id: string;
  street: string;
  city: string;
  province: string;
  postalCode: string;
  coordinates: { lat: number; lng: number };
  label: string;
  isDefault: boolean;
}

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, AsyncPipe, FormsModule, AddressFormComponent],
  templateUrl: './checkout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutComponent {
  private cartService = inject(CartService);
  private paymentService = inject(PaymentService);
  private authService = inject(AuthService);
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  currentStep = signal(1);

  // Step 1: Address
  savedAddresses = signal<Address[]>([]);
  selectedAddressId = signal('');
  showNewAddressForm = signal(false);

  // Step 2: Delivery
  deliveryType = signal<'standard' | 'express' | 'scheduled'>('standard');
  scheduledDate = '';
  scheduledTime = '';

  // Step 3: Payment
  paymentMethod = signal<'payfast' | 'ozow' | 'peach' | null>(null);

  // Step 4: Place order
  placingOrder = signal(false);

  coupon = this.cartService.coupon;
  subtotal = this.cartService.subtotal;
  discount = this.cartService.discount;
  deliveryFee = this.cartService.deliveryFee;
  serviceFee = this.cartService.serviceFee;
  total = this.cartService.total;

  constructor() {
    this.loadAddresses();
  }

  private loadAddresses(): void {
    const user = this.authService.getCurrentUser();
    if (!user) return;

    this.firestore.getCollection<Address>(`users/${user.uid}/addresses`).subscribe((addresses) => {
      this.savedAddresses.set(addresses);
      const defaultAddr = addresses.find((a) => a.isDefault);
      if (defaultAddr) {
        this.selectedAddressId.set(defaultAddr.id);
      } else if (addresses.length > 0) {
        this.selectedAddressId.set(addresses[0].id);
      }
    });
  }

  selectedAddress = computed(() => {
    return this.savedAddresses().find((a) => a.id === this.selectedAddressId());
  });

  nextStep(): void {
    if (this.currentStep() < 4) {
      this.currentStep.update((s) => s + 1);
    }
  }

  prevStep(): void {
    if (this.currentStep() > 1) {
      this.currentStep.update((s) => s - 1);
    }
  }

  canProceedFromStep1 = computed(() => {
    return this.selectedAddressId() || this.savedAddresses().length > 0;
  });

  canProceedFromStep2 = computed(() => {
    if (this.deliveryType() === 'scheduled') {
      return !!this.scheduledDate && !!this.scheduledTime;
    }
    return true;
  });

  paymentMethods = [
    { id: 'payfast' as const, name: 'PayFast', description: 'Credit/Debit card', icon: '💳' },
    { id: 'ozow' as const, name: 'Ozow', description: 'Instant EFT', icon: '🏦' },
    { id: 'peach' as const, name: 'Peach Payments', description: 'Mobile & card', icon: '📱' },
  ];

  placeOrder(): void {
    if (this.placingOrder()) return;
    this.placingOrder.set(true);

    const user = this.authService.getCurrentUser();
    if (!user) {
      this.notificationService.error('Please sign in to place an order');
      this.placingOrder.set(false);
      return;
    }

    const orderData = {
      customerId: user.uid,
      customerName: user.displayName,
      customerEmail: user.email,
      items: this.cartService.items(),
      subtotal: this.subtotal(),
      discount: this.discount(),
      deliveryFee: this.deliveryFee(),
      serviceFee: this.serviceFee(),
      total: this.total(),
      coupon: this.coupon(),
      deliveryAddress: this.selectedAddress(),
      deliveryType: this.deliveryType(),
      paymentMethod: this.paymentMethod(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    this.firestore.addDoc<any>('orders', orderData).subscribe({
      next: (orderId) => {
        this.placingOrder.set(false);
        this.cartService.clearCart();
        this.notificationService.success('Order placed successfully!');
        this.router.navigate(['/customer/order', orderId]);
      },
      error: () => {
        this.placingOrder.set(false);
        this.notificationService.error('Failed to place order. Please try again.');
      },
    });
  }
}
