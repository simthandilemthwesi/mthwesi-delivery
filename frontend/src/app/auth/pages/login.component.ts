import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { AuthService } from '@app/core/services/auth.service';
import { NotificationService } from '@app/core/services/notification.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [RouterLink, FormsModule, DatePipe],
  templateUrl: './login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private authService = inject(AuthService);
  private notificationService = inject(NotificationService);
  private router = inject(Router);

  email = '';
  password = '';
  loading = signal(false);
  error = signal('');
  showOtpInput = signal(false);
  otpCode = '';
  phoneNumber = '';
  confirmationResult: any = null;

  onLogin(): void {
    if (!this.email.trim() || !this.password.trim()) {
      this.error.set('Please fill in all fields');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.authService.login(this.email, this.password).subscribe({
      next: (user: any) => {
        this.loading.set(false);
        this.redirectUser(user.uid);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }

  loginWithGoogle(): void {
    this.loading.set(true);
    this.error.set('');

    this.authService.loginWithGoogle().subscribe({
      next: (user: any) => {
        this.loading.set(false);
        this.redirectUser(user.uid);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }

  sendOtp(): void {
    if (!this.phoneNumber.trim()) {
      this.error.set('Please enter your phone number');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.authService.sendPhoneOTP(this.phoneNumber).subscribe({
      next: (result: any) => {
        this.loading.set(false);
        this.confirmationResult = result;
        this.showOtpInput.set(true);
        this.notificationService.success('OTP sent to your phone');
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }

  verifyOtp(): void {
    if (!this.otpCode.trim()) {
      this.error.set('Please enter the OTP code');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.authService.verifyPhoneOTP(this.confirmationResult, this.otpCode).subscribe({
      next: (user: any) => {
        this.loading.set(false);
        this.redirectUser(user.uid);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set((err as any).message);
      },
    });
  }

  private redirectUser(uid: string): void {
    const user = this.authService.getCurrentUser();
    if (!user) {
      this.router.navigate(['/auth/login']);
      return;
    }
    const roleRoutes: Record<string, string> = {
      customer: '/customer',
      driver: '/driver',
      merchant: '/merchant',
      admin: '/admin',
      support: '/support',
    };
    const route = roleRoutes[user.role || ''] || '/auth/login';
    this.notificationService.success('Login successful!');
    this.router.navigate([route]);
  }
}
