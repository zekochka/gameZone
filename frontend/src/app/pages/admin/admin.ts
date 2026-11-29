import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Tariff, bookingLabels, computerName, errorMessage } from '../../core/models/gamezone';
import { AdminService } from '../../core/services/admin.service';
import { BookingService } from '../../core/services/booking.service';
import { TariffService } from '../../core/services/tariff.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [DatePipe, Icon, MoneyPipe, RouterLink],
  templateUrl: './admin.html',
  styles: [`
    .admin-page { display: grid; gap: 15px; }.admin-page .page-heading, .admin-page > .notice { margin-bottom: 0; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,145px),1fr)); gap: 11px; }
    .metric { display: grid; gap: 6px; padding: 14px; }.metric span { color: var(--muted); font-size: .86rem; }.metric strong { color: var(--purple); font-size: 1.55rem; }
    .table-wrap .text-link { display: inline-block; margin-top: 10px; font-size: .91rem; }
    .tariff-row { display: grid; grid-template-columns: minmax(120px,1fr) minmax(80px,.7fr) minmax(80px,.7fr) auto; align-items: end; gap: 11px; padding-top: 10px; }
    .tariff-row strong { align-self: center; }.tariff-row .button { min-height: 43px; }
    @media (max-width: 820px) { .tariff-row { grid-template-columns: 1fr 1fr; } .tariff-row strong { grid-column: 1 / -1; } }
  `],
})
export class AdminPage {
  readonly admin = inject(AdminService);
  readonly tariffs = inject(TariffService);
  private readonly bookings = inject(BookingService);
  readonly active = computed(() => this.bookings.all().filter(item => item.status === 'active')
    .sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt)));
  readonly computerName = computerName;
  readonly bookingLabels = bookingLabels;
  readonly saving = signal('');
  readonly notice = signal('');
  readonly error = signal('');

  constructor() {
    void Promise.all([this.admin.refresh(), this.bookings.refreshAll(), this.tariffs.refresh()])
      .catch(error => this.error.set(errorMessage(error)));
  }

  nickname(id: string) { return this.admin.users().find(user => user.id === id)?.nickname ?? 'Игрок'; }

  async save(tariff: Tariff, weekdayPrice: number, weekendPrice: number) {
    if (this.saving()) return;
    this.saving.set(tariff.id);
    this.notice.set('');
    this.error.set('');
    try {
      await this.tariffs.update(tariff.id, weekdayPrice, weekendPrice);
      this.notice.set('Тариф «' + tariff.name + '» сохранён.');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.saving.set('');
    }
  }
}
