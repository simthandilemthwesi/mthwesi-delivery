import { Injectable, inject } from '@angular/core';
import { CanActivate, CanActivateChild, Router, UrlTree, Observable } from '@angular/router';
import { of } from 'rxjs';
import { map, take, switchMap } from 'rxjs/operators';
import { AuthService } from '@app/core/services/auth.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate, CanActivateChild {
  private authService = inject(AuthService);
  private router = inject(Router);

  canActivate(): Observable<boolean | UrlTree> {
    return this.authService.authStateReady$.pipe(
      take(1),
      switchMap((ready: boolean) => {
        if (!ready) {
          return this.authService.authStateReady$.pipe(
            take(1),
            map(() => this.checkAuth())
          );
        }
        return of(this.checkAuth());
      })
    );
  }

  canActivateChild(): Observable<boolean | UrlTree> {
    return this.canActivate();
  }

  private checkAuth(): boolean | UrlTree {
    const user = this.authService.getCurrentUser();
    if (!user) {
      return this.router.createUrlTree(['/auth/login']);
    }
    return true;
  }
}
