import { Component, Input, Output, EventEmitter, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { SmartReplyService, DialogflowResponse } from '@app/core/services/smart-reply.service';

export interface ChatMessage {
  id: string;
  text: string;
  sender: 'user' | 'bot' | 'support';
  timestamp: number;
  suggestedReplies?: string[];
  isTyping?: boolean;
}

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
    <div class="flex flex-col h-full bg-white rounded-xl border border-surface-200 overflow-hidden">
      <div class="bg-brand-900 text-white px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-full bg-accent-500 flex items-center justify-center text-sm font-bold">
            {{ supportName.charAt(0) }}
          </div>
          <div>
            <p class="text-sm font-medium">{{ supportName }}</p>
            <p class="text-xs text-white/70">
              @if (isTyping()) {
                <span class="animate-pulse">typing...</span>
              } @else {
                Online
              }
            </p>
          </div>
        </div>
        @if (minimizable) {
          <button (click)="toggleMinimize.emit()" class="text-white/70 hover:text-white">
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 12H4" />
            </svg>
          </button>
        }
      </div>

      <div class="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-hide" #messageContainer>
        @for (msg of messages; track msg.id) {
          <div class="flex" [class.justify-end]="msg.sender === 'user'" [class.justify-start]="msg.sender !== 'user'">
            <div
              class="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm"
              [class.bg-brand-900]="msg.sender === 'user'"
              [class.text-white]="msg.sender === 'user'"
              [class.bg-surface-100]="msg.sender !== 'user'"
              [class.text-surface-900]="msg.sender !== 'user'"
            >
              <p>{{ msg.text }}</p>
              <p class="text-xs mt-1 opacity-50">
                {{ msg.timestamp | date: 'HH:mm' }}
              </p>
            </div>
          </div>

          @if (msg.sender === 'bot' && msg.suggestedReplies?.length) {
            <div class="flex flex-wrap gap-2 pl-2">
              @for (reply of msg.suggestedReplies; track reply) {
                <button
                  (click)="sendMessage(reply)"
                  class="px-3 py-1.5 text-xs font-medium rounded-full border border-surface-300 text-surface-700 hover:bg-surface-100 hover:border-brand-900 transition-colors"
                >
                  {{ reply }}
                </button>
              }
            </div>
          }
        }

        @if (isTyping()) {
          <div class="flex justify-start">
            <div class="bg-surface-100 rounded-2xl px-4 py-3">
              <div class="flex gap-1">
                <div class="w-2 h-2 bg-surface-400 rounded-full animate-bounce" style="animation-delay: 0ms"></div>
                <div class="w-2 h-2 bg-surface-400 rounded-full animate-bounce" style="animation-delay: 150ms"></div>
                <div class="w-2 h-2 bg-surface-400 rounded-full animate-bounce" style="animation-delay: 300ms"></div>
              </div>
            </div>
          </div>
        }
      </div>

      <div class="border-t border-surface-200 p-3">
        <div class="flex gap-2">
          <input
            [(ngModel)]="currentMessage"
            (keydown.enter)="sendMessage(currentMessage)"
            placeholder="Type your message..."
            class="input flex-1"
            [disabled]="isLoading()"
          />
          <button
            (click)="sendMessage(currentMessage)"
            [disabled]="!currentMessage.trim() || isLoading()"
            class="btn-primary !px-3 !rounded-xl"
          >
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatWidgetComponent implements OnInit {
  private smartReplyService = inject(SmartReplyService);

  @Input() supportName = 'Mthwesi Support';
  @Input() minimizable = false;
  @Input() sessionId = this.generateId();
  @Output() toggleMinimize = new EventEmitter<void>();
  @Output() escalate = new EventEmitter<void>();

  messages: ChatMessage[] = [];
  currentMessage = '';

  isLoading = signal(false);
  isTyping = signal(false);

  ngOnInit(): void {
    this.addBotMessage('Hello! Welcome to MthwesiDelivery Support. How can I help you today?', [
      'Track my order',
      'Cancel order',
      'Payment issue',
      'Talk to agent',
    ]);
  }

  sendMessage(text: string): void {
    const message = text.trim();
    if (!message || this.isLoading()) return;

    this.currentMessage = '';
    this.addUserMessage(message);
    this.isLoading.set(true);
    this.isTyping.set(true);

    this.smartReplyService.sendMessage({ text: message, languageCode: 'en-ZA' }).subscribe({
      next: (response: DialogflowResponse) => {
        this.isLoading.set(false);
        this.isTyping.set(false);
        this.addBotMessage(response.replyText, response.suggestedReplies);

        if (response.escalationNeeded) {
          this.escalate.emit();
          this.addBotMessage('I am connecting you with a human agent. Please wait a moment.', [
            'Cancel',
          ]);
        }
      },
      error: () => {
        this.isLoading.set(false);
        this.isTyping.set(false);
        this.addBotMessage('Sorry, I am having trouble connecting. Please try again or contact us directly.', [
          'Try again',
          'Call support',
        ]);
      },
    });
  }

  private addUserMessage(text: string): void {
    this.messages.push({
      id: this.generateId(),
      text,
      sender: 'user',
      timestamp: Date.now(),
    });
  }

  private addBotMessage(text: string, suggestedReplies?: string[]): void {
    this.messages.push({
      id: this.generateId(),
      text,
      sender: 'bot',
      timestamp: Date.now(),
      suggestedReplies,
    });
  }

  private generateId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
