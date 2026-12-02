import { Component, Input, ChangeDetectionStrategy, inject } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

@Component({
  selector: 'app-invoice-pdf',
  standalone: true,
  template: `
    @if (pdfUrl) {
      <div class="w-full h-full min-h-[500px] rounded-xl overflow-hidden border border-surface-200">
        <iframe
          [src]="safeUrl"
          class="w-full h-full min-h-[500px]"
          frameborder="0"
        ></iframe>
      </div>
    } @else {
      <div class="flex items-center justify-center py-16 text-surface-400">
        <p>No invoice available</p>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoicePdfComponent {
  private sanitizer = inject(DomSanitizer);

  private _pdfUrl: string | null = null;
  safeUrl: SafeResourceUrl | null = null;

  @Input()
  set pdfUrl(value: string | null) {
    this._pdfUrl = value;
    this.safeUrl = value ? this.sanitizer.bypassSecurityTrustResourceUrl(value) : null;
  }
  get pdfUrl(): string | null {
    return this._pdfUrl;
  }
}
