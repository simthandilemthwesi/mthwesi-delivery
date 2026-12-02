import { Injectable, inject, signal, computed } from '@angular/core';
import { Firestore, doc, setDoc, getDoc } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { BehaviorSubject, Observable, from, of } from 'rxjs';
import { map, switchMap, tap, catchError } from 'rxjs/operators';

export interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
  vendorId: string;
  vendorName: string;
  vendorType: 'restaurant' | 'grocery' | 'retail';
  variant?: string;
  notes?: string;
  modifiers?: { name: string; price: number }[];
}

export interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue?: number;
  maxDiscount?: number;
}

export interface CartState {
  items: CartItem[];
  coupon: Coupon | null;
  deliveryFee: number;
  serviceFee: number;
  tip: number;
  notes: string;
}

const STORAGE_KEY = 'mthwesi_cart';

@Injectable({ providedIn: 'root' })
export class CartService {
  private firestore = inject(Firestore);
  private auth = inject(Auth);

  private state = signal<CartState>({
    items: [],
    coupon: null,
    deliveryFee: 0,
    serviceFee: 0,
    tip: 0,
    notes: '',
  });

  items = computed(() => this.state().items);
  coupon = computed(() => this.state().coupon);
  deliveryFee = computed(() => this.state().deliveryFee);
  serviceFee = computed(() => this.state().serviceFee);
  tip = computed(() => this.state().tip);
  notes = computed(() => this.state().notes);

  itemCount = computed(() =>
    this.state().items.reduce((sum, item) => sum + item.quantity, 0)
  );

  subtotal = computed(() =>
    this.state().items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  );

  discount = computed(() => {
    const coupon = this.state().coupon;
    if (!coupon) return 0;

    let discount = 0;
    if (coupon.discountType === 'percentage') {
      discount = this.subtotal() * (coupon.discountValue / 100);
      if (coupon.maxDiscount) {
        discount = Math.min(discount, coupon.maxDiscount);
      }
    } else {
      discount = coupon.discountValue;
    }
    return discount;
  });

  total = computed(() =>
    Math.max(0, this.subtotal() - this.discount() + this.deliveryFee() + this.serviceFee() + this.tip())
  );

   private cartChangedSubject: BehaviorSubject<CartItem[]> = new BehaviorSubject<CartItem[]>([]);
  cartChanged$ = this.cartChangedSubject.asObservable();

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<CartState>;
        this.state.update((s) => ({
          ...s,
          ...parsed,
        }));
      }
    } catch {
      // Ignore parse errors
    }
  }

  private saveToStorage(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state()));
    } catch {
      // Ignore storage errors
    }
    this.cartChangedSubject.next(this.state().items);
    this.syncToFirestore();
  }

  private syncToFirestore(): void {
    const user = this.auth.currentUser;
    if (!user) return;

    const cartRef = doc(this.firestore, `carts/${user.uid}`);
    setDoc(cartRef, {
      items: this.state().items,
      updatedAt: Date.now(),
    }).catch(() => {});
  }

  addItem(item: CartItem): void {
    this.state.update((s) => {
      const existingIndex = s.items.findIndex(
        (i) => i.id === item.id && i.vendorId === item.vendorId && i.variant === item.variant
      );

      if (existingIndex >= 0) {
        const updated = [...s.items];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + item.quantity,
        };
        return { ...s, items: updated };
      }

      return { ...s, items: [...s.items, item] };
    });

    this.saveToStorage();
  }

  removeItem(itemId: string): void {
    this.state.update((s) => ({
      ...s,
      items: s.items.filter((i) => i.id !== itemId),
    }));
    this.saveToStorage();
  }

  updateQuantity(itemId: string, quantity: number): void {
    if (quantity <= 0) {
      this.removeItem(itemId);
      return;
    }

    this.state.update((s) => ({
      ...s,
      items: s.items.map((i) => (i.id === itemId ? { ...i, quantity } : i)),
    }));
    this.saveToStorage();
  }

  clearCart(): void {
    this.state.set({
      items: [],
      coupon: null,
      deliveryFee: 0,
      serviceFee: 0,
      tip: 0,
      notes: '',
    });
    this.saveToStorage();
  }

  applyCoupon(coupon: Coupon): void {
    this.state.update((s) => ({ ...s, coupon }));
    this.saveToStorage();
  }

  removeCoupon(): void {
    this.state.update((s) => ({ ...s, coupon: null }));
    this.saveToStorage();
  }

  setDeliveryFee(fee: number): void {
    this.state.update((s) => ({ ...s, deliveryFee: fee }));
    this.saveToStorage();
  }

  setServiceFee(fee: number): void {
    this.state.update((s) => ({ ...s, serviceFee: fee }));
    this.saveToStorage();
  }

  setTip(amount: number): void {
    this.state.update((s) => ({ ...s, tip: amount }));
    this.saveToStorage();
  }

  setNotes(notes: string): void {
    this.state.update((s) => ({ ...s, notes }));
    this.saveToStorage();
  }

  getVendorIds(): string[] {
    return [...new Set(this.state().items.map((i) => i.vendorId))];
  }

  getItemsByVendor(vendorId: string): CartItem[] {
    return this.state().items.filter((i) => i.vendorId === vendorId);
  }

  syncFromFirestore(): Observable<CartItem[]> {
    const user = this.auth.currentUser;
    if (!user) return of([]);

    const cartRef = doc(this.firestore, `carts/${user.uid}`);
    return from(getDoc(cartRef)).pipe(
      map((snap: any) => {
        if (snap.exists()) {
          const data = snap.data() as { items: CartItem[] };
          if (data.items?.length) {
            this.state.update((s) => ({ ...s, items: data.items }));
            this.saveToStorage();
          }
          return data.items || [];
        }
        return [];
      }),
      catchError(() => of([]))
    );
  }
}
