import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { BookingSlot, Tariff, hourMs, localDate, localTime, priceFor } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { GameStore } from './game-store';

@Injectable({ providedIn: 'root' })
export class TariffService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly store = inject(GameStore);
  private readonly remote = signal<Tariff[]>([]);
  readonly tariffs = computed(() => environment.useMock ? this.store.state().tariffs : this.remote());

  async refresh() {
    if (!environment.useMock) this.remote.set(await this.api.request<Tariff[]>('GET', '/tariffs'));
  }

  initialSlot(): BookingSlot {
    const date = new Date();
    date.setMinutes(60, 0, 0);
    const tariff = this.tariffs().find(item => item.id === 'three') ?? this.tariffs()[0];
    return { date: localDate(date), time: tariff?.fixedStart ?? localTime(date), tariffId: tariff?.id ?? '' };
  }

  quote(slot: BookingSlot, tariffs = this.tariffs()) {
    const tariff = tariffs.find(item => item.id === slot.tariffId);
    if (!tariff || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)) return null;
    const start = new Date(slot.date + 'T' + (tariff.fixedStart ?? slot.time) + ':00');
    if (Number.isNaN(start.getTime()) || localDate(start) !== slot.date) return null;
    const end = new Date(start);
    if (tariff.fixedStart) end.setHours(start.getHours() + tariff.hours);
    else end.setTime(start.getTime() + tariff.hours * hourMs);
    return { tariff, startsAt: start.toISOString(), endsAt: end.toISOString(), cost: priceFor(tariff, start) };
  }

  async update(id: string, weekdayPrice: number, weekendPrice: number) {
    this.auth.requireAdmin();
    if (![weekdayPrice, weekendPrice].every(price => Number.isSafeInteger(price) && price > 0)) {
      throw new Error('Укажите положительные целые цены.');
    }
    if (!environment.useMock) {
      const saved = await this.api.request<Tariff>('PUT', '/tariffs/' + id, { weekdayPrice, weekendPrice });
      this.remote.update(list => list.map(item => item.id === id ? saved : item));
      return;
    }
    await this.store.change(data => {
      const tariff = data.tariffs.find(item => item.id === id);
      if (!tariff) throw new Error('Тариф не найден.');
      Object.assign(tariff, { weekdayPrice, weekendPrice });
    });
  }
}
