import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AdminStatistics, User } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ComputerService } from './computer.service';
import { GameStore } from './game-store';

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly store = inject(GameStore);
  private readonly computers = inject(ComputerService);
  private readonly remoteUsers = signal<User[]>([]);
  private readonly remoteStatistics = signal<AdminStatistics | null>(null);
  readonly users = computed(() => this.auth.isAdmin()
    ? (environment.useMock ? this.store.state().users : this.remoteUsers()) : []);

  readonly statistics = computed(() => {
    if (!this.auth.isAdmin()) return null;
    if (!environment.useMock) return this.remoteStatistics();
    const data = this.store.state();
    const counts = { free: 0, busy: 0, blocked: 0 };
    for (const computer of data.computers) {
      const status = this.computers.status(computer);
      counts[status === 'Blocked' ? 'blocked' : status === 'Occupied' ? 'busy' : 'free']++;
    }
    const revenue = data.transactions.reduce((total, item) => item.type === 'topup' ? total : total - item.amount, 0);
    return { total: data.computers.length, ...counts, revenue };
  });

  async refresh() {
    this.auth.requireAdmin();
    if (environment.useMock) return;
    const [users, statistics] = await Promise.all([
      this.api.request<User[]>('GET', '/admin/users'),
      this.api.request<AdminStatistics>('GET', '/admin/statistics'),
    ]);
    this.remoteUsers.set(users);
    this.remoteStatistics.set(statistics);
  }
}
