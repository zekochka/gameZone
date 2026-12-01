import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export const supportCategories = {
  booking: 'Бронирование',
  technical: 'Технические проблемы',
  payment: 'Оплата и тарифы',
  unknown: 'Не определено',
};
export type SupportCategory = keyof typeof supportCategories;
export type SupportStatus = 'New' | 'Processed';
export type ChatRole = 'User' | 'Assistant' | 'Admin';

export interface ChatMessage {
  id: string;
  content: string;
  role: ChatRole;
  createdAt: string;
}

interface ChatExchange {
  message: ChatMessage;
  reply: ChatMessage;
  available: boolean;
}

export interface SupportItem {
  id: string;
  userId: string;
  nickname: string;
  content: string;
  category: SupportCategory;
  status: SupportStatus;
  createdAt: string;
}

export interface SupportDetail {
  request: SupportItem;
  login: string;
  assistantReply: string | null;
  processedAt: string | null;
  processedBy: string | null;
  adminReply: string | null;
}

export interface SupportCount {
  status: SupportStatus;
  category: SupportCategory;
  count: number;
}

@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly api = inject(ApiService);

  history() { return this.api.request<ChatMessage[]>('GET', '/chat/history'); }
  status() { return this.api.request<{ available: boolean }>('GET', '/chat/status'); }
  send(content: string) { return this.api.request<ChatExchange>('POST', '/chat/message', { content }); }

  list(status: SupportStatus, category: SupportCategory | '') {
    const query = new URLSearchParams({ status });
    if (category) query.set('category', category);
    return this.api.request<{ requests: SupportItem[]; counts: SupportCount[] }>('GET', `/support/requests?${query}`);
  }

  detail(id: string) { return this.api.request<SupportDetail>('GET', `/support/requests/${id}`); }

  changeCategory(id: string, category: SupportCategory) {
    return this.api.request<SupportDetail>('PATCH', `/support/requests/${id}/category`, { category });
  }

  process(id: string, category: SupportCategory, adminReply: string) {
    return this.api.request<SupportDetail>('PATCH', `/support/requests/${id}/process`, { category, adminReply });
  }
}
