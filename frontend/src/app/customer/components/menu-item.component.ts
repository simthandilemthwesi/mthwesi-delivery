import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, signal } from '@angular/core';

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  dietaryTags: string[];
  isAvailable: boolean;
  options?: { name: string; choices: { name: string; price: number }[] }[];
}

@Component({
  selector: 'app-menu-item',
  standalone: true,
  imports: [],
  templateUrl: './menu-item.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuItemComponent {
  @Input({ required: true }) item!: MenuItem;
  @Input() quantity = 0;
  @Output() addToCart = new EventEmitter<number>();

  showModal = signal(false);
  selectedOptions: Record<string, string> = {};
  notes = '';
}
