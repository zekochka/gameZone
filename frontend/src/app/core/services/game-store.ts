import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { TransactionType } from '../models/gamezone';
import { DemoData, createDemoData } from './demo-data';

const storageKey = 'gamezone.demo.v1';

@Injectable({ providedIn: 'root' })
export class GameStore {
  private readonly data = signal<DemoData>(this.load());
  readonly state = this.data.asReadonly();

  private load(): DemoData {
    if (environment.useMock) {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        try {
          const data = JSON.parse(saved) as DemoData;
          const admin = data.users.find(user => user.id === 'admin' && user.nickname === 'Администратор');
          if (admin) admin.nickname = 'admin';
          return data;
        }
        catch { /* Recreate invalid demo data. */ }
      }
      const demo = createDemoData();
      localStorage.setItem(storageKey, JSON.stringify(demo));
      return demo;
    }
    return { users: [], computers: [], bookings: [], tariffs: [], transactions: [] };
  }

  constructor() {
    if (!environment.useMock) return;
    const synchronize = (event: StorageEvent) => {
      if (event.key === storageKey && event.newValue) this.data.set(this.load());
    };
    window.addEventListener('storage', synchronize);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', synchronize));
  }

  async change<T>(update: (data: DemoData) => T): Promise<T> {
    const commit = () => {
      const next = this.load();
      const result = update(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
      this.data.set(next);
      return result;
    };
    return navigator.locks ? navigator.locks.request(storageKey, commit) : commit();
  }
}

export function applyTransaction(data: DemoData, userId: string, type: TransactionType, amount: number, description: string) {
  const user = data.users.find(item => item.id === userId);
  if (!user) throw new Error('Пользователь не найден.');
  if (user.balance + amount < 0) throw new Error('Недостаточно средств на балансе.');
  user.balance += amount;
  if (type === 'topup') user.totalTopups += amount;
  data.transactions.unshift({ id: crypto.randomUUID(), userId, type, amount, description, createdAt: new Date().toISOString() });
  return user;
}

@Injectable({ providedIn: 'root' })
export class ClubClock {
  private readonly tick = signal(Date.now());
  readonly now = this.tick.asReadonly();

  constructor() {
    const timer = setInterval(() => this.tick.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
