import { Component, OnInit, OnDestroy, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { NgIf, NgFor } from '@angular/common';

interface LangOption {
  code: string;
  label: string;
}

@Component({
  selector: 'app-language-selector',
  standalone: true,
  imports: [NgIf, NgFor],
  template: `
    <div class="relative">
      <select
        #langSelect
        (change)="onLanguageChange(langSelect.value)"
        class="appearance-none bg-white/10 border border-white/20 text-white text-sm rounded-lg px-4 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-[var(--green-secondary)] cursor-pointer"
      >
        <option *ngFor="let lang of languages" [value]="lang.code" [selected]="lang.code === currentLang">
          {{ lang.label }}
        </option>
      </select>
      <svg class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-white" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 10l5 5 5-5z"/>
      </svg>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageSelectorComponent implements OnInit, OnDestroy {
  @Output() languageChanged = new EventEmitter<string>();

  languages: LangOption[] = [
    { code: 'en', label: 'English' },
    { code: 'af', label: 'Afrikaans' },
    { code: 'xh', label: 'isiXhosa' },
    { code: 'zu', label: 'isiZulu' },
    { code: 'nso', label: 'Sesotho sa Leboa' },
    { code: 'st', label: 'Sesotho' },
    { code: 'tn', label: 'Setswana' },
    { code: 'fr', label: 'French' },
    { code: 'pt', label: 'Portuguese' },
  ];

  currentLang = 'en';
  private scriptEl: HTMLScriptElement | null = null;

  ngOnInit(): void {
    const saved = localStorage.getItem('mthwesi_lang');
    if (saved) {
      this.currentLang = saved;
    }
    this.loadGoogleTranslate();
  }

  ngOnDestroy(): void {
    if (this.scriptEl && document.head.contains(this.scriptEl)) {
      document.head.removeChild(this.scriptEl);
    }
  }

  private loadGoogleTranslate(): void {
    if ((window as any).google?.translate) return;

    this.scriptEl = document.createElement('script');
    this.scriptEl.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    this.scriptEl.async = true;

    (window as any).googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement(
        {
          pageLanguage: 'en',
          includedLanguages: this.languages.map(l => l.code).join(','),
          layout: (window as any).google.translate.TranslateElement.InlineLayout.SIMPLE,
          autoDisplay: false,
        },
        'google_translate_element'
      );
    };

    document.head.appendChild(this.scriptEl);
  }

  onLanguageChange(code: string): void {
    this.currentLang = code;
    localStorage.setItem('mthwesi_lang', code);
    this.languageChanged.emit(code);

    try {
      const auth = (window as any).__firebase_auth;
      if (auth?.currentUser) {
        import('firebase/firestore').then(({ doc, setDoc, getFirestore }) => {
          const db = getFirestore();
          setDoc(doc(db, 'users', auth.currentUser.uid), { preferredLang: code }, { merge: true });
        });
      }
    } catch {
      // Firestore sync best-effort
    }
  }
}
