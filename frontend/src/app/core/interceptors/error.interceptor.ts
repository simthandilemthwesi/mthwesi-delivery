import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { NotificationService } from '@app/core/services/notification.service';

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const notificationService = inject(NotificationService);

  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      let message = 'An unexpected error occurred';

      if (error.error instanceof ErrorEvent) {
        message = `Network error: ${error.error.message}`;
      } else {
        switch (error.status) {
          case 0:
            message = 'Unable to connect to the server. Please check your internet connection.';
            break;
          case 400:
            message = error.error?.message || 'Invalid request. Please check your input.';
            break;
          case 401:
            message = 'Your session has expired. Please log in again.';
            break;
          case 403:
            message = 'You do not have permission to perform this action.';
            break;
          case 404:
            message = 'The requested resource was not found.';
            break;
          case 409:
            message = error.error?.message || 'A conflict occurred. Please try again.';
            break;
          case 429:
            message = 'Too many requests. Please slow down and try again.';
            break;
          case 500:
            message = 'Server error. Our team has been notified.';
            break;
          case 502:
          case 503:
            message = 'Service temporarily unavailable. Please try again later.';
            break;
          default:
            message = error.error?.message || `Error ${error.status}: ${error.statusText}`;
        }
      }

      if (!req.url.includes('auth/')) {
        notificationService.error(message, 'Error');
      }

      return throwError(() => error);
    })
  );
};
