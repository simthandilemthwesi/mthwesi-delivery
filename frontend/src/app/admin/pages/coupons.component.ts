import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FirestoreService } from '@app/core/services/firestore.service';
import { NotificationService } from '@app/core/services/notification.service';

interface CouponCampaign {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  usageLimit: number;
  usageCount: number;
  applicableVerticals: string[];
  startDate: string;
  endDate: string;
  isActive: boolean;
}

@Component({
  selector: 'app-admin-coupons',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './coupons.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminCouponsComponent {
  private firestore = inject(FirestoreService);
  private notificationService = inject(NotificationService);

  coupons = signal<CouponCampaign[]>([]);
  loading = signal(true);
  showForm = signal(false);
  generating = signal(false);

  form: Partial<CouponCampaign> = {
    code: '',
    discountType: 'percentage',
    discountValue: 10,
    minOrderValue: 0,
    maxDiscount: 50,
    usageLimit: 100,
    applicableVerticals: [],
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    isActive: true,
  };

  verticals = ['food', 'grocery', 'retail', 'parcel'];

  constructor() {
    this.loadCoupons();
  }

  private loadCoupons(): void {
    this.firestore.getCollection<CouponCampaign>('coupons', [
      this.firestore.orderByField('createdAt', 'desc'),
    ]).subscribe((coupons: CouponCampaign[]) => {
      this.coupons.set(coupons);
      this.loading.set(false);
    });
  }

  toggleVertical(v: string): void {
    const verts = this.form.applicableVerticals || [];
    if (verts.includes(v)) {
      this.form.applicableVerticals = verts.filter((x) => x !== v);
    } else {
      this.form.applicableVerticals = [...verts, v];
    }
  }

  saveCoupon(): void {
    if (!this.form.code || !this.form.discountValue) {
      this.notificationService.warning('Code and value are required');
      return;
    }

    this.firestore.addDoc<any>('coupons', { ...this.form, createdAt: new Date().toISOString(), usageCount: 0 }).subscribe({
      next: () => {
        this.notificationService.success('Coupon created');
        this.showForm.set(false);
        this.loadCoupons();
      },
      error: () => this.notificationService.error('Failed to create coupon'),
    });
  }

  toggleActive(coupon: CouponCampaign): void {
    this.firestore.updateDoc<any>(`coupons/${coupon.id}`, { isActive: !coupon.isActive }).subscribe({
      next: () => this.loadCoupons(),
    });
  }

  generateMonthly(): void {
    this.generating.set(true);
    const code = `MONTHLY-${new Date().toISOString().slice(0, 7).replace('-', '')}`;
    this.firestore.addDoc<any>('coupons', {
      code,
      discountType: 'percentage',
      discountValue: 15,
      minOrderValue: 100,
      maxDiscount: 75,
      usageLimit: 1000,
      applicableVerticals: ['food', 'grocery', 'retail'],
      isActive: true,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
      usageCount: 0,
      isMonthly: true,
    }).subscribe({
      next: () => {
        this.generating.set(false);
        this.notificationService.success(`Monthly coupon ${code} generated`);
        this.loadCoupons();
      },
    });
  }
}
