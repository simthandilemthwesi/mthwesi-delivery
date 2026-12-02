import { Injectable, inject, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import {
  Auth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  onAuthStateChanged,
  User,
  GoogleAuthProvider,
  signInWithPopup,
  PhoneAuthProvider,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  linkWithCredential,
} from '@angular/fire/auth';
import { Firestore, doc, setDoc, getDoc, updateDoc } from '@angular/fire/firestore';
import { BehaviorSubject, Observable, from, throwError } from 'rxjs';
import { map, switchMap, tap, catchError } from 'rxjs/operators';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  phoneNumber: string | null;
  role: 'customer' | 'driver' | 'merchant' | 'admin' | 'support' | null;
  isActive: boolean;
  createdAt: number;
  lastLoginAt: number;
  fcmTokens?: string[];
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private router = inject(Router);
  private ngZone = inject(NgZone);

   private currentUserSubject: BehaviorSubject<AppUser | null> = new BehaviorSubject<AppUser | null>(null);
   private authStateReadySubject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);

  currentUser$ = this.currentUserSubject.asObservable();
  authStateReady$ = this.authStateReadySubject.asObservable();

  private recaptchaVerifier: RecaptchaVerifier | null = null;

  constructor() {
    onAuthStateChanged(this.auth, (user) => {
      this.ngZone.run(() => {
        if (user) {
          this.syncUserWithFirestore(user);
        } else {
          this.currentUserSubject.next(null);
          this.authStateReadySubject.next(true);
        }
      });
    });
  }

  private async syncUserWithFirestore(firebaseUser: User): Promise<void> {
    try {
      const userRef = doc(this.firestore, `users/${firebaseUser.uid}`);
      const userSnap = await getDoc(userRef);

      if (userSnap.exists()) {
        const appUser = userSnap.data() as AppUser;
        await updateDoc(userRef, { lastLoginAt: Date.now() });
        this.currentUserSubject.next({ ...appUser, lastLoginAt: Date.now() });
      } else {
        const newUser: AppUser = {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
          phoneNumber: firebaseUser.phoneNumber,
          role: null,
          isActive: true,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        };
        await setDoc(userRef, newUser);
        this.currentUserSubject.next(newUser);
      }
    } catch (error) {
      console.error('Error syncing user with Firestore:', error);
    } finally {
      this.authStateReadySubject.next(true);
    }
  }

  login(email: string, password: string): Observable<User> {
    return from(this.ngZone.runOutsideAngular(() =>
      signInWithEmailAndPassword(this.auth, email, password)
    )).pipe(
      map((cred) => cred.user),
      catchError((error) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  register(email: string, password: string, displayName: string, role: AppUser['role']): Observable<User> {
    return from(
      this.ngZone.runOutsideAngular(() =>
        createUserWithEmailAndPassword(this.auth, email, password)
      )
    ).pipe(
      switchMap(async (cred: any) => {
        await updateProfile(cred.user, { displayName });
        const userRef = doc(this.firestore, `users/${cred.user.uid}`);
        const appUser: AppUser = {
          uid: cred.user.uid,
          email: cred.user.email,
          displayName,
          photoURL: null,
          phoneNumber: null,
          role,
          isActive: true,
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        };
        await setDoc(userRef, appUser);
        if (cred.user) {
          await sendEmailVerification(cred.user);
        }
        return cred.user;
      }),
      catchError((error: any) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  loginWithGoogle(): Observable<User> {
    const provider = new GoogleAuthProvider();
    return from(
      this.ngZone.runOutsideAngular(() =>
        signInWithPopup(this.auth, provider)
      )
    ).pipe(
      map((cred: any) => cred.user),
      catchError((error: any) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  sendPhoneOTP(phoneNumber: string): Observable<any> {
    if (!this.recaptchaVerifier) {
      this.recaptchaVerifier = new RecaptchaVerifier(this.auth, 'recaptcha-container', {
        size: 'invisible',
      });
    }
    return from(
      this.ngZone.runOutsideAngular(() =>
        signInWithPhoneNumber(this.auth, phoneNumber, this.recaptchaVerifier!)
      )
    ).pipe(
      catchError((error: any) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  verifyPhoneOTP(confirmationResult: any, otp: string): Observable<User> {
    return from(confirmationResult.confirm(otp)).pipe(
      map((result: any) => result.user),
      catchError((error: any) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  logout(): Observable<void> {
    return from(this.ngZone.runOutsideAngular(() => signOut(this.auth))).pipe(
      tap(() => {
        this.currentUserSubject.next(null);
        this.router.navigate(['/auth/login']);
      })
    );
  }

  sendPasswordReset(email: string): Observable<void> {
    return from(sendPasswordResetEmail(this.auth, email)).pipe(
      catchError((error: any) => {
        const message = this.getAuthErrorMessage(error.code);
        return throwError(() => new Error(message));
      })
    );
  }

  sendVerificationEmail(): Observable<void> {
    const user = this.auth.currentUser;
    if (!user) return throwError(() => new Error('No authenticated user'));
    return from(sendEmailVerification(user));
  }

  updateProfile(data: { displayName?: string; photoURL?: string; phoneNumber?: string }): Observable<void> {
    const user = this.auth.currentUser;
    if (!user) return throwError(() => new Error('No authenticated user'));

    return from(updateProfile(user, data)).pipe(
      switchMap(async () => {
        const userRef = doc(this.firestore, `users/${user.uid}`);
        await updateDoc(userRef, data);
      })
    );
  }

  updateUserRole(uid: string, role: AppUser['role']): Observable<void> {
    const userRef = doc(this.firestore, `users/${uid}`);
    return from(updateDoc(userRef, { role }));
  }

  getCurrentUser(): AppUser | null {
    return this.currentUserSubject.value;
  }

  getFirebaseUser(): User | null {
    return this.auth.currentUser;
  }

  async getIdToken(): Promise<string | null> {
    const user = this.auth.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }

  isLoggedIn(): boolean {
    return this.auth.currentUser !== null;
  }

  private getAuthErrorMessage(code: string): string {
    const messages: Record<string, string> = {
      'auth/user-not-found': 'No account found with this email',
      'auth/wrong-password': 'Incorrect password',
      'auth/invalid-email': 'Invalid email address',
      'auth/invalid-credential': 'Invalid credentials',
      'auth/email-already-in-use': 'An account with this email already exists',
      'auth/weak-password': 'Password must be at least 6 characters',
      'auth/too-many-requests': 'Too many attempts. Please try again later',
      'auth/user-disabled': 'This account has been disabled',
      'auth/operation-not-allowed': 'This sign-in method is not allowed',
      'auth/popup-closed-by-user': 'Sign-in popup was closed',
      'auth/cancelled-popup-request': 'Sign-in was cancelled',
      'auth/network-request-failed': 'Network error. Please check your connection',
    };
    return messages[code] || 'An unexpected error occurred. Please try again';
  }
}
