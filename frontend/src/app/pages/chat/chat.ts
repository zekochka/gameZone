import { DatePipe } from '@angular/common';
import { Component, ElementRef, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { errorMessage } from '../../core/models/gamezone';
import { ChatMessage, SupportService } from '../../core/services/support.service';
import { Icon } from '../../layout/sidebar/sidebar';

@Component({
  imports: [DatePipe, Icon],
  templateUrl: './chat.html',
  styles: [`
    .chat-page { max-width: 1000px; }
    .availability { display: inline-flex; gap: 7px; align-items: center; color: var(--muted); }
    .availability::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    .availability.online { color: var(--green); }
    .chat-panel { overflow: hidden; }
    .history { display: flex; flex-direction: column; gap: 14px; height: clamp(250px, 55dvh, 640px); overflow: auto; padding: clamp(14px, 2vw, 24px); }
    .placeholder { margin: auto; text-align: center; color: var(--muted); }
    .message { align-self: flex-start; max-width: min(80%, 610px); background: #242134; border: 1px solid #3a3450; border-radius: 13px; padding: 9px 12px; }
    .message.user { align-self: flex-end; background: #422658; border-color: #674489; }
    .message.admin { border-color: #8251a3; }
    .message header { color: var(--purple); display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 10px; margin-bottom: 3px; font-size: .83rem; }
    .message time { color: var(--muted); font-size: .78rem; }
    .message p { white-space: pre-wrap; overflow-wrap: anywhere; }
    .generating { color: var(--muted); }
    .composer { display: grid; gap: 9px; padding: 14px; border-top: 1px solid var(--border); }
    .composer-row { display: flex; align-items: end; gap: 10px; }
    textarea { width: 100%; min-height: 62px; resize: vertical; font: inherit; background: #161621; color: var(--text); border: 1px solid #3a384e; border-radius: 9px; padding: 9px 12px; }
    textarea:focus-visible { outline: 2px solid var(--purple); outline-offset: 2px; }
    .composer-meta { display: flex; gap: 8px; flex-wrap: wrap; justify-content: space-between; }
    @media (max-width: 540px) { .composer-row { flex-direction: column; } .message { max-width: 92%; } }
  `],
})
export class ChatPage {
  private readonly support = inject(SupportService);
  private readonly injector = inject(Injector);
  private readonly log = viewChild.required<ElementRef<HTMLElement>>('log');
  private refreshing = false;
  private checking = false;
  readonly messages = signal<ChatMessage[]>([]);
  readonly draft = signal('');
  readonly pending = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly available = signal<boolean | null>(null);
  readonly authors = { User: 'Вы', Assistant: 'GameZone Assistant', Admin: 'Администратор' };

  constructor() {
    void this.refreshHistory(true);
    void this.refreshStatus();
    interval(8000).pipe(takeUntilDestroyed()).subscribe(() => {
      void this.refreshHistory();
      void this.refreshStatus();
    });
  }

  onEnter(event: Event) {
    if (!(event instanceof KeyboardEvent) || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.send();
  }

  async send() {
    const content = this.draft().trim();
    if (!content || this.draft().length > 2000 || this.pending() || this.loading()) return;
    this.error.set('');
    this.pending.set(content);
    this.draft.set('');
    this.scrollToLatest();
    try {
      const exchange = await this.support.send(content);
      this.messages.update(messages => [...messages, exchange.message, exchange.reply]);
      this.available.set(exchange.available);
    } catch (error) {
      this.draft.set(content);
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set('');
      this.scrollToLatest();
      void this.refreshHistory();
    }
  }

  private async refreshHistory(initial = false) {
    if (this.refreshing || this.pending()) return;
    this.refreshing = true;
    const previous = this.messages();
    try {
      const messages = await this.support.history();
      if (this.pending() || previous !== this.messages()) return;
      if (messages.length !== previous.length || messages.some((message, index) => message.id !== previous[index]?.id)) {
        this.messages.set(messages);
        this.scrollToLatest();
      }
    } catch (error) {
      if (initial) this.error.set(errorMessage(error));
    } finally {
      this.refreshing = false;
      this.loading.set(false);
    }
  }

  private async refreshStatus() {
    if (this.checking || this.pending()) return;
    this.checking = true;
    try {
      this.available.set((await this.support.status()).available);
    } catch {
      this.available.set(false);
    } finally {
      this.checking = false;
    }
  }

  private scrollToLatest() {
    afterNextRender(() => {
      const element = this.log().nativeElement;
      element.scrollTop = element.scrollHeight;
    }, { injector: this.injector });
  }
}
