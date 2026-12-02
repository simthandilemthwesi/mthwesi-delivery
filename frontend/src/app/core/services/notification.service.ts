import { Injectable, inject } from '@angular/core';
import { Messaging, getToken, onMessage, deleteToken } from '@angular/fire/messaging';
import { Firestore, doc, updateDoc, arrayUnion } from '@angular/fire/firestore';
import { Auth } from '@angular/fire/auth';
import { ToastrService } from 'ngx-toastr';
import { Observable, from, of } from 'rxjs';
import { switchMap, catchError, tap } from 'rxjs/operators';
import { environment } from '@env/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private toastr = inject(ToastrService);
  private messaging = inject(Messaging);
  private firestore = inject(Firestore);
  private auth = inject(Auth);
  private authService = inject(AuthService);

  private fcmToken: string | null = null;

  constructor() {
    this.listenForMessages();
  }

  success(message: string, title?: string): void {
    this.toastr.success(message, title || 'Success');
  }

  error(message: string, title?: string): void {
    this.toastr.error(message, title || 'Error');
  }

  info(message: string, title?: string): void {
    this.toastr.info(message, title || 'Info');
  }

  warning(message: string, title?: string): void {
    this.toastr.warning(message, title || 'Warning');
  }

  clear(): void {
    this.toastr.clear();
  }

  requestFcmToken(): Observable<string | null> {
    if (!this.messaging) return of(null);

    return from(
      getToken(this.messaging, {
        vapidKey: environment.firebase.messagingSenderId,
      })
    ).pipe(
      switchMap(async (token) => {
        if (token) {
          this.fcmToken = token;
          const user = this.auth.currentUser;
          if (user) {
            const userRef = doc(this.firestore, `users/${user.uid}`);
            await updateDoc(userRef, {
              fcmTokens: arrayUnion(token),
            });
          }
          return token;
        }
        return null;
      }),
      catchError(() => of(null))
    );
  }

  removeFcmToken(): Observable<boolean> {
    if (!this.fcmToken || !this.messaging) return of(true);

    return from(deleteToken(this.messaging)).pipe(
      tap(() => {
        this.fcmToken = null;
      }),
      catchError(() => of(true))
    );
  }

  private listenForMessages(): void {
    if (!this.messaging) return;

    onMessage(this.messaging, (payload) => {
      const notification = payload.notification;
      if (notification) {
        this.info(notification.body || '', notification.title || 'New Notification');

        if (payload.data) {
          this.handleNotificationData(payload.data);
        }
      }
    });
  }

  private handleNotificationData(data: { [key: string]: string }): void {
    if (data['type'] === 'order_update' && data['orderId']) {
      // Navigation to order handled by components
    }
  }
}
