import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-rating',
  standalone: true,
  template: `
    <div class="flex items-center gap-0.5" [class.cursor-pointer]="interactive">
      @for (star of stars; track $index) {
        <button
          type="button"
          class="transition-colors duration-150"
          [class.cursor-default]="!interactive"
          [style.width.px]="starSize"
          [style.height.px]="starSize"
          (click)="onStarClick($index + 1)"
          (mouseenter)="onHover($index + 1)"
          (mouseleave)="onHoverLeave()"
        >
          <svg [style.width.px]="starSize" [style.height.px]="starSize" viewBox="0 0 24 24" fill="none">
            <defs>
              <linearGradient [id]="'star-grad-' + $index">
                <stop [attr.offset]="star.fillPercent + '%'" [attr.stop-color]="activeColor" />
                <stop [attr.offset]="star.fillPercent + '%'" [attr.stop-color]="inactiveColor" />
              </linearGradient>
            </defs>
            <path
              [attr.fill]="'url(#star-grad-' + $index + ')'"
              d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
            />
          </svg>
        </button>
      }
      @if (showValue) {
        <span class="ml-2 text-sm font-medium text-surface-600">{{ value }}</span>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatingComponent {
  @Input() value = 0;
  @Input() max = 5;
  @Input() interactive = false;
  @Input() showValue = false;
  @Input() starSize = 20;
  @Input() activeColor = '#F59E0B';
  @Input() inactiveColor = '#e2e8f0';
  @Output() ratingChange = new EventEmitter<number>();

  hoverValue = 0;

  get stars(): { fillPercent: number }[] {
    const currentValue = this.interactive && this.hoverValue > 0 ? this.hoverValue : this.value;
    return Array.from({ length: this.max }, (_, i) => {
      const starIndex = i + 1;
      let fillPercent = 0;
      if (currentValue >= starIndex) {
        fillPercent = 100;
      } else if (currentValue > i && currentValue < starIndex) {
        fillPercent = ((currentValue - i) / 1) * 100;
      }
      return { fillPercent };
    });
  }

  onStarClick(star: number): void {
    if (!this.interactive) return;
    this.value = star;
    this.ratingChange.emit(star);
  }

  onHover(star: number): void {
    if (!this.interactive) return;
    this.hoverValue = star;
  }

  onHoverLeave(): void {
    this.hoverValue = 0;
  }
}
