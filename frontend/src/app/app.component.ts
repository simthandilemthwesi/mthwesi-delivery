import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { FooterComponent } from './shared/components/footer.component';
import { LanguageSelectorComponent } from './shared/components/language-selector.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, AsyncPipe, FooterComponent, LanguageSelectorComponent],
  template: `
    <app-language-selector />
    <router-outlet />
    <app-footer />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}
