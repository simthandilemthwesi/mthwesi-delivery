import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './forgot-password.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);

  email = '';
  loading = signal(false);
  error = signal('');
  success = signal(false);

  onSubmit(): void {
    if (!this.email.trim()) {
      this.error.set('Please enter your email address');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.authService.sendPasswordReset(this.email).subscribe({
      next: () => {
        this.loading.set(false);
        this.success.set(true);
        this.notificationService.success('Password reset email sent!');
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }
}
