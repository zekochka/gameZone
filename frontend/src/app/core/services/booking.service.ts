import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Booking, BookingSlot, TimeInterval, computerName, hourMs, priceFor, withCurrentStatus } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ComputerService } from './computer.service';
import { ClubClock, GameStore, applyTransaction } from './game-store';
import { TariffService } from './tariff.service';

function overlaps(a: TimeInterval, b: TimeInterval) {
  return Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
}

@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly store = inject(GameStore);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly tariffs = inject(TariffService);
  private readonly computers = inject(ComputerService);
  private readonly clock = inject(ClubClock);
  private readonly remoteMine = signal<Booking[]>([]);
  private readonly remoteAll = signal<Booking[]>([]);
  private allRequestNumber = 0;
  private allAppliedRequest = 0;
  readonly now = this.clock.now;
  readonly all = computed(() => {
    if (!this.auth.isAdmin()) return [];
    return this.withStatuses(environment.useMock ? this.store.state().bookings : this.remoteAll());
  });
  readonly mine = computed(() => {
    const userId = this.auth.user()?.id;
    if (!userId) return [];
    return this.withStatuses((environment.useMock ? this.store.state().bookings : this.remoteMine()).filter(item => item.userId === userId));
  });

  private withStatuses(list: Booking[]) {
    return list.map(item => withCurrentStatus(item, this.now()));
  }

  async refreshMine() {
    if (!environment.useMock) this.remoteMine.set(await this.api.request<Booking[]>('GET', '/bookings/my'));
  }

  async refreshAll() {
    this.auth.requireAdmin();
    if (environment.useMock) return;
    const request = ++this.allRequestNumber;
    const bookings = await this.api.request<Booking[]>('GET', '/bookings');
    if (request < this.allAppliedRequest) return;
    this.allAppliedRequest = request;
    this.remoteAll.set(bookings);
  }

  checkSlot(id: number, interval: TimeInterval) {
    const computer = this.computers.computers().find(item => item.id === id);
    if (!computer || this.computers.status(computer) === 'Blocked') return computerName(id) + ' заблокирован.';
    if (this.computers.intervals(computer).some(item => overlaps(item, interval))) {
      return computerName(id) + ' занят в выбранное время.';
    }
    return '';
  }

  async checkout(computerIds: number[], slot: BookingSlot) {
    const user = this.auth.requireUser();
    if (user.role !== 'User') throw new Error('Бронирование доступно игрокам.');
    if (!computerIds.length) throw new Error('Выберите хотя бы один компьютер.');
    if (new Set(computerIds).size !== computerIds.length) throw new Error('Уберите повторяющиеся компьютеры.');
    if (!environment.useMock) {
      await this.api.request('POST', '/bookings/checkout', { computerIds, ...slot });
      await this.refreshAfterChange();
      return;
    }
    await this.store.change(data => {
      const quote = this.tariffs.quote(slot, data.tariffs);
      if (!quote || Date.parse(quote.startsAt) < Date.now()) throw new Error('Выберите дату и время в будущем.');
      const order: Booking[] = computerIds.map(computerId => ({
        id: crypto.randomUUID(), computerId, userId: user.id, tariffId: quote.tariff.id, tariffName: quote.tariff.name,
        startsAt: quote.startsAt, endsAt: quote.endsAt, cost: quote.cost, status: 'reserved',
      }));
      for (const booking of order) {
        const computer = data.computers.find(item => item.id === booking.computerId);
        if (!computer || computer.blocked) throw new Error(computerName(booking.computerId) + ' заблокирован.');
        const conflict = data.bookings.some(item => item.computerId === booking.computerId &&
          item.status !== 'completed' && item.status !== 'cancelled' && overlaps(item, booking));
        if (conflict) throw new Error(computerName(booking.computerId) + ' занят в выбранное время.');
        applyTransaction(data, user.id, 'payment', -booking.cost, 'Бронирование ' + computer.name);
        data.bookings.unshift(booking);
      }
    });
  }

  async cancel(id: string) {
    const user = this.auth.requireUser();
    if (!environment.useMock) {
      await this.api.request('PATCH', '/bookings/' + id + '/cancel');
      await this.refreshAfterChange(user.role === 'Admin');
      return;
    }
    await this.store.change(data => {
      const booking = data.bookings.find(item => item.id === id && (user.role === 'Admin' || item.userId === user.id));
      if (!booking || withCurrentStatus(booking, Date.now()).status !== 'reserved') {
        throw new Error('Отмена доступна до начала бронирования.');
      }
      booking.status = 'cancelled';
      applyTransaction(data, booking.userId, 'refund', booking.cost, 'Отмена брони ' + computerName(booking.computerId));
    });
  }

  session(computerId: number) {
    if (!this.auth.isAdmin()) return { current: undefined, upcoming: [] };
    const bookings = environment.useMock ? this.all() : this.remoteAll();
    const items = bookings.filter(item => item.computerId === computerId);
    return {
      current: items.find(item => item.status === 'active'),
      upcoming: items.filter(item => item.status === 'reserved').sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
    };
  }

  async extend(id: string, hours: number) {
    this.auth.requireAdmin();
    if (!Number.isInteger(hours) || hours < 1 || hours > 24) throw new Error('Укажите от 1 до 24 часов.');
    if (!environment.useMock) {
      await this.api.request('PATCH', '/bookings/' + id + '/extend', { hours });
      await this.refreshAfterChange(true);
      return;
    }
    await this.store.change(data => {
      const booking = data.bookings.find(item => item.id === id);
      if (!booking || withCurrentStatus(booking, Date.now()).status !== 'active') throw new Error('Активный сеанс не найден.');
      const start = Date.parse(booking.endsAt);
      const end = new Date(start + hours * hourMs).toISOString();
      const conflict = data.bookings.some(item => item.id !== id && item.computerId === booking.computerId &&
        item.status !== 'cancelled' && item.status !== 'completed' &&
        overlaps(item, { startsAt: booking.endsAt, endsAt: end }));
      if (conflict) throw new Error('Продление пересекается со следующей бронью.');
      const hourly = data.tariffs.find(item => item.id === 'hour');
      if (!hourly) throw new Error('Почасовой тариф не найден.');
      let amount = 0;
      for (let hour = 0; hour < hours; hour++) amount += priceFor(hourly, new Date(start + hour * hourMs));
      applyTransaction(data, booking.userId, 'payment', -amount, 'Продление сеанса ' + computerName(booking.computerId));
      booking.endsAt = end;
      booking.cost += amount;
    });
  }

  async complete(id: string) {
    this.auth.requireAdmin();
    if (!environment.useMock) {
      await this.api.request('PATCH', '/bookings/' + id + '/complete');
      await this.refreshAfterChange(true);
      return;
    }
    await this.store.change(data => {
      const now = Date.now();
      const booking = data.bookings.find(item => item.id === id);
      if (!booking || withCurrentStatus(booking, now).status !== 'active') throw new Error('Активный сеанс не найден.');
      booking.endsAt = new Date(now).toISOString();
      booking.status = 'completed';
    });
  }

  private async refreshAfterChange(admin = false) {
    await Promise.allSettled([this.auth.refresh(), this.computers.refresh(), admin ? this.refreshAll() : this.refreshMine()]);
  }
}
