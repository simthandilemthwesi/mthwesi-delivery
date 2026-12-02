import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-loading',
  standalone: true,
  template: `
    <div class="flex flex-col items-center justify-center py-12 gap-4">
      <div class="relative">
        <div class="w-12 h-12 border-4 border-surface-200 rounded-full"></div>
        <div class="w-12 h-12 border-4 border-brand-900 border-t-transparent rounded-full animate-spin absolute inset-0"></div>
      </div>
      @if (message) {
        <p class="text-surface-500 text-sm font-medium">{{ message }}</p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingComponent {
  @Input() message: string | null = null;
}
