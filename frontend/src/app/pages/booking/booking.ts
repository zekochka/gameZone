import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BookingSlot, Computer, computerName, errorMessage, localDate } from '../../core/models/gamezone';
import { AdminService } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth.service';
import { BookingService } from '../../core/services/booking.service';
import { ComputerService } from '../../core/services/computer.service';
import { TariffService } from '../../core/services/tariff.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [DatePipe, RouterLink, Icon, MoneyPipe],
  templateUrl: './booking.html',
  styleUrl: './booking.css',
})
export class BookingPage {
  readonly auth = inject(AuthService);
  readonly computers = inject(ComputerService);
  readonly bookings = inject(BookingService);
  readonly tariffs = inject(TariffService);
  readonly admin = inject(AdminService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('computerDialog');
  readonly chosen = signal<number[]>([]);
  readonly focused = signal<Computer | null>(null);
  readonly slot = signal(this.tariffs.initialSlot());
  readonly draft = signal(this.slot());
  readonly balance = computed(() => this.auth.user()?.balance ?? 0);
  readonly today = computed(() => localDate(new Date(this.bookings.now())));
  readonly quote = computed(() => this.tariffs.quote(this.slot()));
  readonly preview = computed(() => this.tariffs.quote(this.draft()));
  readonly total = computed(() => (this.quote()?.cost ?? 0) * this.chosen().length);
  readonly pageError = signal('');
  readonly dialogError = signal('');
  readonly notice = signal('');
  readonly paying = signal(false);
  readonly acting = signal(false);
  readonly hours = signal(1);
  readonly statusLabels = { free: 'Свободен', busy: 'Занят', selected: 'Выбран', blocked: 'Заблокирован' };
  readonly legend = Object.entries(this.statusLabels);
  readonly computerName = computerName;
  readonly rows = computed(() => [0, 1, 2, 3, 4, 5].map(index => this.computers.computers()
    .filter(computer => Math.floor((computer.id - 1) / 5) === index)
    .sort((a, b) => a.id - b.id)));
  readonly checkoutIssue = computed(() => {
    if (!this.chosen().length) return '';
    return this.slotIssue(this.chosen(), this.quote()) || (this.total() > this.balance() ? 'Недостаточно средств на балансе.' : '');
  });
  readonly draftIssue = computed(() => {
    const computer = this.focused();
    if (!computer) return '';
    return this.slotIssue([...new Set([...this.chosen(), computer.id])], this.preview());
  });
  readonly session = computed(() => {
    const id = this.focused()?.id;
    return id && this.auth.isAdmin() ? this.bookings.session(id) : { current: undefined, next: undefined };
  });
  readonly currentComputer = computed(() => {
    const selected = this.focused();
    return this.auth.isAdmin() ? this.computers.computers().find(item => item.id === selected?.id) ?? selected : selected;
  });
  readonly timer = computed(() => {
    const end = this.session().current?.endsAt;
    if (!end) return '';
    const remaining = Math.max(0, Math.ceil((Date.parse(end) - this.bookings.now()) / 1000));
    return [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
  });

  constructor() {
    void Promise.all([
      this.computers.refresh(), this.tariffs.refresh(),
      ...(this.auth.isAdmin() ? [this.bookings.refreshAll(), this.admin.refresh()] : []),
    ]).then(() => {
      if (!this.slot().tariffId) this.updateSlot('tariffId', this.tariffs.initialSlot().tariffId);
    }).catch(error => this.pageError.set(errorMessage(error)));
  }

  state(computer: Computer) {
    if (computer.blocked) return 'blocked';
    if (this.chosen().includes(computer.id)) return 'selected';
    const quote = this.quote();
    if (!this.auth.isAdmin() && quote && this.bookings.checkSlot(computer.id, quote)) return 'busy';
    return this.computers.status(computer);
  }

  async open(computer: Computer) {
    if (this.paying() || (!this.auth.isAdmin() && computer.blocked)) return;
    this.draft.set({ ...this.slot() });
    this.dialogError.set('');
    this.hours.set(1);
    this.focused.set(computer);
    this.dialog().nativeElement.showModal();
    try {
      const detail = await this.computers.get(computer.id);
      if (this.focused()?.id === computer.id) this.focused.set(detail);
    } catch (error) {
      this.dialogError.set(errorMessage(error));
    }
  }

  close() {
    this.dialog().nativeElement.close();
  }

  isFixed(slot: BookingSlot) {
    return !!this.tariffs.tariffs().find(tariff => tariff.id === slot.tariffId)?.fixedStart;
  }

  updateSlot(field: keyof BookingSlot, value: string, inDialog = false) {
    const target = inDialog ? this.draft : this.slot;
    target.update(slot => {
      const next = { ...slot, [field]: value };
      if (field === 'tariffId') next.time = this.tariffs.tariffs().find(item => item.id === value)?.fixedStart ?? next.time;
      return next;
    });
    if (!inDialog) {
      this.pageError.set('');
      this.notice.set('');
    }
  }

  add(id: number) {
    if (this.draftIssue()) return;
    const exists = this.chosen().includes(id);
    this.slot.set(this.draft());
    if (!exists) this.chosen.update(items => [...items, id]);
    this.notice.set('');
    this.pageError.set('');
    this.close();
  }

  remove(id: number) {
    this.chosen.update(items => items.filter(item => item !== id));
    this.pageError.set('');
  }

  async checkout() {
    if (this.paying() || this.checkoutIssue() || !this.chosen().length) return;
    this.paying.set(true);
    this.pageError.set('');
    this.notice.set('');
    try {
      await this.bookings.checkout(this.chosen(), this.slot());
      this.chosen.set([]);
      this.notice.set('Бронь оплачена. Она уже в истории.');
    } catch (error) {
      this.pageError.set(errorMessage(error));
    } finally {
      this.paying.set(false);
    }
  }

  nickname(id: string) {
    return this.admin.users().find(user => user.id === id)?.nickname ?? 'Игрок';
  }

  async operate(action: 'extend' | 'complete' | 'block') {
    const computer = this.currentComputer();
    if (!computer || this.acting()) return;
    const active = this.session().current;
    this.acting.set(true);
    this.dialogError.set('');
    try {
      if (action === 'block') {
        await this.computers.block(computer.id, !computer.blocked);
      } else if (active) {
        if (action === 'extend') await this.bookings.extend(active.id, this.hours());
        else await this.bookings.complete(active.id);
      }
    } catch (error) {
      this.dialogError.set(errorMessage(error));
    } finally {
      this.acting.set(false);
    }
  }

  private slotIssue(ids: number[], quote: ReturnType<TariffService['quote']>) {
    if (!quote || Date.parse(quote.startsAt) < this.bookings.now()) return 'Выберите дату и время в будущем.';
    return ids.map(id => this.bookings.checkSlot(id, quote)).find(Boolean) ?? '';
  }
}
