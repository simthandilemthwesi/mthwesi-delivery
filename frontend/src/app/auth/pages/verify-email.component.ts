import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './verify-email.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyEmailComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  resending = signal(false);
  resent = signal(false);

  resendVerification(): void {
    this.resending.set(true);
    this.resent.set(false);

    this.authService.sendVerificationEmail().subscribe({
      next: () => {
        this.resending.set(false);
        this.resent.set(true);
        this.notificationService.success('Verification email resent!');
      },
      error: (err: unknown) => {
        this.resending.set(false);
        this.notificationService.error((err as any).message || 'Failed to resend verification email');
      },
    });
  }

  checkVerification(): void {
    this.authService.getFirebaseUser()?.reload().then(() => {
      const user = this.authService.getFirebaseUser();
      if (user?.emailVerified) {
        this.notificationService.success('Email verified! You can now sign in.');
        this.router.navigate(['/auth/login']);
      } else {
        this.notificationService.info('Email not yet verified. Please check your inbox.');
      }
    });
  }
}
