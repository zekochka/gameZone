import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Booking, bookingLabels, computerName, errorMessage } from '../../core/models/gamezone';
import { BookingService } from '../../core/services/booking.service';
import { WalletService } from '../../core/services/wallet.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [DatePipe, RouterLink, Icon, MoneyPipe],
  templateUrl: './history.html',
  styles: [`
    .tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
    .tabs .active { background: #47265f; border-color: #8153a9; }
    .empty { min-height: 110px; display: grid; justify-items: start; align-content: center; gap: 8px; }
    .positive { color: var(--green); }.negative { color: var(--red); }
    .confirm-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 9px; margin-top: 14px; }
  `],
})
export class HistoryPage {
  private readonly bookings = inject(BookingService);
  private readonly wallet = inject(WalletService);
  private readonly route = inject(ActivatedRoute);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('confirmation');
  readonly cancelTarget = signal<Booking | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly dialogError = signal('');
  readonly notice = signal(this.route.snapshot.queryParamMap.get('topped') === '1' ? 'Баланс пополнен.' : '');
  readonly tab = signal(this.route.snapshot.queryParamMap.get('tab') === 'transactions' ? 'transactions' : 'bookings');
  readonly records = computed(() => [...this.bookings.mine()].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)));
  readonly transactions = computed(() => [...this.wallet.transactions()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));
  readonly bookingLabels = bookingLabels;
  readonly computerName = computerName;
  readonly types = { topup: 'Пополнение', payment: 'Списание', refund: 'Возврат' };

  constructor() {
    void Promise.all([this.bookings.refreshMine(), this.wallet.refresh()]).catch(error => this.error.set(errorMessage(error)));
  }

  ask(item: Booking) {
    this.dialogError.set('');
    this.cancelTarget.set(item);
    this.dialog().nativeElement.showModal();
  }

  close() { if (!this.busy()) this.dialog().nativeElement.close(); }

  async cancel() {
    const target = this.cancelTarget();
    if (!target || this.busy()) return;
    this.busy.set(true);
    this.dialogError.set('');
    try {
      await this.bookings.cancel(target.id);
      this.dialog().nativeElement.close();
      this.notice.set('Бронь отменена. Средства возвращены на баланс.');
      await this.wallet.refresh();
    } catch (error) {
      if (this.dialog().nativeElement.open) this.dialogError.set(errorMessage(error));
      else this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
