import { Injectable, inject } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { Observable, from, throwError, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';
import { HttpClient } from '@angular/common/http';
import { environment } from '@env/environment';

export interface DialogflowMessage {
  text: string;
  languageCode: string;
}

export interface DialogflowResponse {
  replyText: string;
  suggestedReplies: string[];
  intentName: string;
  confidence: number;
  parameters: Record<string, any>;
  escalationNeeded: boolean;
  escalationReason?: string;
}

@Injectable({ providedIn: 'root' })
export class SmartReplyService {
  private functions = inject(Functions);
  private http = inject(HttpClient);

  sendMessage(message: DialogflowMessage): Observable<DialogflowResponse> {
    return from(
      httpsCallable(this.functions, 'dialogflowCXWebhook')({
        sessionId: this.generateSessionId(),
        text: message.text,
        languageCode: message.languageCode || 'en-ZA',
      })
    ).pipe(
      map((result: any) => {
        const data = result.data as any;
        return {
          replyText: data.replyText || 'I am not sure how to respond to that.',
          suggestedReplies: data.suggestedReplies || [],
          intentName: data.intentName || '',
          confidence: data.confidence || 0,
          parameters: data.parameters || {},
          escalationNeeded: data.escalationNeeded || false,
          escalationReason: data.escalationReason,
        } as DialogflowResponse;
      }),
      catchError((error) => {
        console.error('Dialogflow error:', error);
        return of({
          replyText: 'Sorry, I am having trouble connecting right now. Please try again.',
          suggestedReplies: ['Talk to a human', 'Go back'],
          intentName: 'fallback',
          confidence: 0,
          parameters: {},
          escalationNeeded: true,
          escalationReason: 'Service unavailable',
        } as DialogflowResponse);
      })
    );
  }

  sendMessageN8n(text: string, sessionId: string): Observable<DialogflowResponse> {
    const url = `${environment.n8n.webhookUrl}/chat`;
    return this.http.post<any>(url, {
      sessionId,
      message: text,
      source: 'mthwesi-delivery',
    }).pipe(
      map((data) => ({
        replyText: data.replyText || data.output || '',
        suggestedReplies: data.suggestedReplies || [],
        intentName: data.intent || '',
        confidence: data.confidence || 1,
        parameters: data.parameters || {},
        escalationNeeded: data.escalate || false,
        escalationReason: data.escalationReason,
      } as DialogflowResponse)),
      catchError(() => {
        return of({
          replyText: 'Unable to process your message. Please try again.',
          suggestedReplies: ['Talk to support'],
          intentName: 'error',
          confidence: 0,
          parameters: {},
          escalationNeeded: true,
          escalationReason: 'N8n service unavailable',
        } as DialogflowResponse);
      })
    );
  }

  escalateToHuman(sessionId: string, context: string): Observable<void> {
    return from(
      httpsCallable(this.functions, 'escalateToSupport')({
        sessionId,
        context,
        timestamp: Date.now(),
      })
    ).pipe(
      map(() => void 0),
      catchError(() => of(void 0))
    );
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
