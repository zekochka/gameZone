import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Computer, TimeInterval, withCurrentStatus } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ClubClock, GameStore } from './game-store';

@Injectable({ providedIn: 'root' })
export class ComputerService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly store = inject(GameStore);
  private readonly clock = inject(ClubClock);
  private readonly remote = signal<Computer[]>([]);

  readonly computers = computed(() => environment.useMock ? this.store.state().computers : this.remote());
  readonly active = computed(() => {
    const now = this.clock.now();
    return this.store.state().bookings.map(item => withCurrentStatus(item, now)).filter(item => item.status === 'active');
  });

  busyUntil(computer: Computer, now = this.clock.now()) {
    const end = environment.useMock ? this.active().find(item => item.computerId === computer.id)?.endsAt : computer.busyUntil;
    return end && Date.parse(end) > now ? end : undefined;
  }

  status(computer: Computer, now = this.clock.now()): 'free' | 'busy' | 'blocked' {
    return computer.blocked ? 'blocked' : this.busyUntil(computer, now) ? 'busy' : 'free';
  }

  intervals(computer: Computer): TimeInterval[] {
    return environment.useMock
      ? this.store.state().bookings.filter(item => item.computerId === computer.id && item.status !== 'cancelled' && item.status !== 'completed')
      : computer.occupiedIntervals ?? [];
  }

  async refresh() {
    if (!environment.useMock) this.remote.set(await this.api.request<Computer[]>('GET', '/computers'));
  }

  async get(id: number) {
    if (!environment.useMock) return this.api.request<Computer>('GET', '/computers/' + id);
    const computer = this.computers().find(item => item.id === id);
    if (!computer) throw new Error('Компьютер не найден.');
    return computer;
  }

  async block(id: number, blocked: boolean) {
    this.auth.requireAdmin();
    if (!environment.useMock) {
      const saved = await this.api.request<Computer>('PATCH', '/computers/' + id + '/block', { blocked });
      this.remote.update(list => list.map(item => item.id === id ? saved : item));
      return;
    }
    await this.store.change(data => {
      const computer = data.computers.find(item => item.id === id);
      if (!computer) throw new Error('Компьютер не найден.');
      computer.blocked = blocked;
    });
  }
}
