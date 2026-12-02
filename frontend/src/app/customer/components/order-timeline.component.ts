import { Component, Input, ChangeDetectionStrategy, computed } from '@angular/core';

@Component({
  selector: 'app-order-timeline',
  standalone: true,
  templateUrl: './order-timeline.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderTimelineComponent {
  @Input({ required: true }) currentStatus = 'pending';

  steps = [
    { key: 'placed', label: 'Placed', icon: '📝' },
    { key: 'confirmed', label: 'Confirmed', icon: '✅' },
    { key: 'preparing', label: 'Preparing', icon: '👨‍🍳' },
    { key: 'picked_up', label: 'Picked Up', icon: '📦' },
    { key: 'in_transit', label: 'In Transit', icon: '🚗' },
    { key: 'delivered', label: 'Delivered', icon: '🏠' },
  ];

  statusOrder = ['placed', 'confirmed', 'preparing', 'picked_up', 'in_transit', 'delivered'];

  currentIndex = computed(() => {
    const idx = this.statusOrder.indexOf(this.currentStatus);
    return idx >= 0 ? idx : 0;
  });

  isCompleted(stepIndex: number): boolean {
    return stepIndex <= this.currentIndex();
  }

  isCurrent(stepIndex: number): boolean {
    return stepIndex === this.currentIndex();
  }
}
