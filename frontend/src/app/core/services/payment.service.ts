import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Firestore, doc, getDoc, setDoc, updateDoc } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { Observable, from, throwError } from 'rxjs';
import { map, switchMap, catchError } from 'rxjs/operators';
import { environment } from '@env/environment';

export interface PayFastConfig {
  merchantId: string;
  merchantKey: string;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
  nameFirst: string;
  nameLast: string;
  emailAddress: string;
  mPaymentId: string;
  amount: number;
  itemName: string;
  itemDescription: string;
}

export interface OzowConfig {
  siteCode: string;
  countryCode: string;
  currencyCode: string;
  amount: number;
  transactionReference: string;
  bankReference: string;
  cancelUrl: string;
  errorUrl: string;
  successUrl: string;
  notifyUrl: string;
  customer: string;
  isTest: boolean;
}

export interface PeachConfig {
  amount: number;
  currency: string;
  reference: string;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  notifyUrl: string;
  email: string;
  name: string;
}

export interface PaymentResult {
  success: boolean;
  transactionId: string;
  reference: string;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  provider: 'payfast' | 'ozow' | 'peach';
  amount: number;
  metadata?: Record<string, any>;
}

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private http = inject(HttpClient);
  private firestore = inject(Firestore);
  private functions = inject(Functions);

  initPayFast(config: PayFastConfig): Observable<string> {
    const payfastUrl = 'https://sandbox.payfast.co.za/eng/process';
    const params = new URLSearchParams({
      merchant_id: config.merchantId,
      merchant_key: config.merchantKey,
      return_url: config.returnUrl,
      cancel_url: config.cancelUrl,
      notify_url: config.notifyUrl,
      name_first: config.nameFirst,
      name_last: config.nameLast,
      email_address: config.emailAddress,
      m_payment_id: config.mPaymentId,
      amount: config.amount.toFixed(2),
      item_name: config.itemName,
      item_description: config.itemDescription,
    });

    return from(this.savePaymentRecord({
      transactionId: config.mPaymentId,
      reference: config.mPaymentId,
      provider: 'payfast',
      amount: config.amount,
      status: 'pending',
      success: false,
    })).pipe(
      map(() => `${payfastUrl}?${params.toString()}`)
    );
  }

  initOzow(config: OzowConfig): Observable<string> {
    return from(
      httpsCallable(this.functions, 'initOzowPayment')(config)
    ).pipe(
      map((result: any) => result.data.url as string),
      catchError((error) => {
        console.error('Ozow init error:', error);
        return throwError(() => new Error('Failed to initialize Ozow payment'));
      })
    );
  }

  initPeachPayment(config: PeachConfig): Observable<PaymentResult> {
    return from(
      httpsCallable(this.functions, 'initPeachPayment')(config)
    ).pipe(
      map((result: any) => result.data as PaymentResult),
      switchMap((payment) =>
        this.savePaymentRecord(payment).pipe(map(() => payment))
      ),
      catchError((error) => {
        console.error('Peach init error:', error);
        return throwError(() => new Error('Failed to initialize Peach payment'));
      })
    );
  }

  processRefund(transactionId: string, amount?: number): Observable<PaymentResult> {
    return from(
      httpsCallable(this.functions, 'processRefund')({ transactionId, amount })
    ).pipe(
      map((result: any) => result.data as PaymentResult),
      catchError((error) => {
        console.error('Refund error:', error);
        return throwError(() => new Error('Failed to process refund'));
      })
    );
  }

  getPaymentStatus(transactionId: string): Observable<PaymentResult | null> {
    const paymentRef = doc(this.firestore, `payments/${transactionId}`);
    return from(getDoc(paymentRef)).pipe(
      map((snap) => {
        if (snap.exists()) {
          return snap.data() as PaymentResult;
        }
        return null;
      })
    );
  }

  handleWebhook(payload: any, provider: string): Observable<void> {
    return from(
      httpsCallable(this.functions, 'handlePaymentWebhook')({ payload, provider })
    ).pipe(
      map(() => void 0),
      catchError((error) => {
        console.error('Webhook error:', error);
        return throwError(() => new Error('Failed to process webhook'));
      })
    );
  }

  private savePaymentRecord(payment: PaymentResult): Observable<void> {
    const paymentRef = doc(this.firestore, `payments/${payment.transactionId}`);
    return from(setDoc(paymentRef, {
      ...payment,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }));
  }
}
