import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap, catchError } from 'rxjs';
import { AuthService } from '@app/core/services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);

  const isApiRequest =
    req.url.includes('/api/') ||
    req.url.includes('workers.dev') ||
    req.url.includes('cloudfunctions');

  if (!isApiRequest) {
    return next(req);
  }

  return from(authService.getIdToken()).pipe(
    switchMap((token: string | null) => {
      if (token) {
        const cloned = req.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`,
          },
        });
        return next(cloned);
      }
      return next(req);
    }),
    catchError(() => next(req))
  );
};
