import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Computer, ComputerStatus, TimeInterval } from '../models/gamezone';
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
  private requestNumber = 0;
  private appliedRequest = 0;

  readonly computers = computed(() => environment.useMock ? this.store.state().computers : this.remote());
  busyUntil(computer: Computer) {
    if (!environment.useMock) return computer.busyUntil;
    const now = this.clock.now();
    return this.intervals(computer).find(item => Date.parse(item.startsAt) <= now && now < Date.parse(item.endsAt))?.endsAt;
  }

  status(computer: Computer): ComputerStatus {
    if (!environment.useMock) return computer.status;
    if (computer.blocked) return 'Blocked';
    if (this.busyUntil(computer)) return 'Occupied';
    return this.intervals(computer).length ? 'Reserved' : 'Available';
  }

  intervals(computer: Computer): TimeInterval[] {
    return environment.useMock
      ? this.store.state().bookings.filter(item => item.computerId === computer.id && item.status !== 'cancelled'
          && item.status !== 'completed' && Date.parse(item.endsAt) > this.clock.now())
      : computer.occupiedIntervals ?? [];
  }

  async refresh() {
    if (environment.useMock) return;
    const request = ++this.requestNumber;
    const computers = await this.api.request<Computer[]>('GET', '/computers');
    if (request < this.appliedRequest) return;
    this.appliedRequest = request;
    this.remote.set(computers);
  }

  async block(id: number, blocked: boolean) {
    this.auth.requireAdmin();
    if (!environment.useMock) {
      const saved = await this.api.request<Computer>('PATCH', '/computers/' + id + '/block', { blocked });
      this.appliedRequest = ++this.requestNumber;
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
