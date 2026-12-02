import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="flex flex-col items-center justify-center py-16 px-4">
      <div class="w-20 h-20 rounded-full bg-surface-100 flex items-center justify-center mb-6">
        <span class="text-3xl">{{ icon }}</span>
      </div>
      <h3 class="text-lg font-semibold text-surface-900 mb-2">{{ title }}</h3>
      @if (description) {
        <p class="text-surface-500 text-sm text-center max-w-sm mb-6">{{ description }}</p>
      }
      @if (actionLabel) {
        <button (click)="actionClick.emit()" class="btn-primary">
          {{ actionLabel }}
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyStateComponent {
  @Input() icon = '📭';
  @Input() title = 'Nothing here yet';
  @Input() description: string | null = null;
  @Input() actionLabel: string | null = null;
  @Output() actionClick = new EventEmitter<void>();
}
