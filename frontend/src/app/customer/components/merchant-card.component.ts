import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Merchant {
  id: string;
  name: string;
  image: string;
  rating: number;
  deliveryTime: string;
  deliveryFee: number;
  categories: string[];
  isOpen: boolean;
  priceRange: number;
}

@Component({
  selector: 'app-merchant-card',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './merchant-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MerchantCardComponent {
  @Input({ required: true }) merchant!: Merchant;
  @Input() viewMode: 'grid' | 'list' = 'grid';
}
