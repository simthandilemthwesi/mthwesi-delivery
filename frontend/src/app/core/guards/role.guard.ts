import { Injectable, inject } from '@angular/core';
import { CanActivate, CanActivateChild, Router, ActivatedRouteSnapshot, UrlTree, Observable } from '@angular/router';
import { of } from 'rxjs';
import { map, take, switchMap } from 'rxjs/operators';
import { AuthService } from '@app/core/services/auth.service';

@Injectable({ providedIn: 'root' })
export class RoleGuard implements CanActivate, CanActivateChild {
  private authService = inject(AuthService);
  private router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot): Observable<boolean | UrlTree> {
    const allowedRoles = route.data['roles'] as string[];

    if (!allowedRoles || allowedRoles.length === 0) {
      return of(true);
    }

    return this.authService.authStateReady$.pipe(
      take(1),
      switchMap((ready: boolean) => {
        if (!ready) {
          return this.authService.authStateReady$.pipe(
            take(1),
            map(() => this.checkRole(allowedRoles))
          );
        }
        return of(this.checkRole(allowedRoles));
      })
    );
  }

  canActivateChild(route: ActivatedRouteSnapshot): Observable<boolean | UrlTree> {
    return this.canActivate(route);
  }

  private checkRole(allowedRoles: string[]): boolean | UrlTree {
    const user = this.authService.getCurrentUser();

    if (!user) {
      return this.router.createUrlTree(['/auth/login']);
    }

    if (!user.role || !allowedRoles.includes(user.role)) {
      switch (user.role) {
        case 'customer':
          return this.router.createUrlTree(['/customer']);
        case 'driver':
          return this.router.createUrlTree(['/driver']);
        case 'merchant':
          return this.router.createUrlTree(['/merchant']);
        case 'admin':
          return this.router.createUrlTree(['/admin']);
        case 'support':
          return this.router.createUrlTree(['/support']);
        default:
          return this.router.createUrlTree(['/auth/login']);
      }
    }

    return true;
  }
}
