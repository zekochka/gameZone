import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Transaction, User } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { GameStore, applyTransaction } from './game-store';

export const topupLimits = { min: 500, max: 100_000 };

@Injectable({ providedIn: 'root' })
export class WalletService {
  private readonly store = inject(GameStore);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly remote = signal<Transaction[]>([]);
  readonly transactions = computed(() => {
    const id = this.auth.user()?.id;
    return (environment.useMock ? this.store.state().transactions : this.remote()).filter(item => item.userId === id);
  });

  async refresh() {
    if (!environment.useMock) this.remote.set(await this.api.request<Transaction[]>('GET', '/wallet/transactions'));
  }

  async topup(amount: number) {
    const user = this.auth.requireUser();
    if (!Number.isSafeInteger(amount) || amount < topupLimits.min || amount > topupLimits.max) {
      throw new Error('Введите целую сумму от 500 до 100 000 ₸.');
    }
    if (!environment.useMock) {
      const key = 'gamezone.pendingTopup.' + user.id + '.' + amount;
      const requestId = sessionStorage.getItem(key) ?? crypto.randomUUID();
      sessionStorage.setItem(key, requestId);
      const profile = await this.api.request<User>('POST', '/wallet/topup', { amount, requestId });
      sessionStorage.removeItem(key);
      this.auth.setRemoteUser(profile);
      return;
    }
    await this.store.change(data => applyTransaction(data, user.id, 'topup', amount, 'Пополнение баланса'));
  }
}
