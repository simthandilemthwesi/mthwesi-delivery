import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-error-state',
  standalone: true,
  template: `
    <div class="flex flex-col items-center justify-center py-16 px-4">
      <div class="w-20 h-20 rounded-full bg-danger-50 flex items-center justify-center mb-6">
        <span class="text-3xl">⚠️</span>
      </div>
      <h3 class="text-lg font-semibold text-surface-900 mb-2">{{ title }}</h3>
      @if (message) {
        <p class="text-surface-500 text-sm text-center max-w-sm mb-6">{{ message }}</p>
      }
      @if (showRetry) {
        <button (click)="retry.emit()" class="btn-primary">
          Try Again
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorStateComponent {
  @Input() title = 'Something went wrong';
  @Input() message: string | null = null;
  @Input() showRetry = true;
  @Output() retry = new EventEmitter<void>();
}
