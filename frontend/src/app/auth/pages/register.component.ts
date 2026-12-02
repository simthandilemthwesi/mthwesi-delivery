import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService, AppUser } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './register.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  name = '';
  email = '';
  phone = '';
  password = '';
  confirmPassword = '';
  role: AppUser['role'] = 'customer';
  acceptTerms = false;

  loading = signal(false);
  error = signal('');

  onRegister(): void {
    this.error.set('');

    if (!this.name.trim() || !this.email.trim() || !this.password.trim() || !this.confirmPassword.trim()) {
      this.error.set('Please fill in all required fields');
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.error.set('Passwords do not match');
      return;
    }

    if (this.password.length < 6) {
      this.error.set('Password must be at least 6 characters');
      return;
    }

    if (!this.acceptTerms) {
      this.error.set('You must accept the terms and conditions');
      return;
    }

    this.loading.set(true);

    this.authService.register(this.email, this.password, this.name, this.role).subscribe({
      next: () => {
        this.loading.set(false);
        this.notificationService.success('Account created! Please check your email to verify your account.');
        this.router.navigate(['/auth/verify-email']);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }
}
