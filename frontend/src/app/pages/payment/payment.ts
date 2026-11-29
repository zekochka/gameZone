import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { errorMessage } from '../../core/models/gamezone';
import { UserService } from '../../core/services/user.service';
import { WalletService, topupLimits } from '../../core/services/wallet.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [ReactiveFormsModule, RouterLink, Icon, MoneyPipe],
  template: `
    <div class="page payment-page">
      <header class="page-heading"><gz-icon name="wallet" /><div><h1>GameZone Pay</h1><p>Пополнение клубного баланса</p></div></header>
      <div class="payment-grid">
        <section class="panel section">
          <h2>Сумма пополнения</h2>
          <form class="fields" (submit)="$event.preventDefault(); submit()">
            <div class="amounts">@for (price of presets; track price) {
              <button type="button" class="button small" [class.active]="amount.value === price" [disabled]="paying()" (click)="amount.setValue(price)">{{ price | money }}</button>
            }</div>
            <label class="field">Сумма, ₸<input type="number" [formControl]="amount" [min]="limits.min" [max]="limits.max" step="1" placeholder="Введите сумму"></label>
            <p class="hint">От {{ limits.min | money }} до {{ limits.max | money }}</p>
            @if (error()) { <p class="notice" role="alert">{{ error() }}</p> }
            <button class="button primary" type="submit" [disabled]="paying()"><gz-icon name="card" />{{ paying() ? 'Пополнение…' : 'Оплатить' }}</button>
            <a class="text-link" routerLink="/booking">Вернуться к бронированию</a>
          </form>
        </section>
        <aside class="panel section">
          <gz-icon class="wallet-icon" name="wallet" /><h2>Клубный кошелёк</h2>
          <p class="muted">Текущий баланс</p><strong class="balance">{{ (user.profile()?.balance ?? 0) | money }}</strong>
          @if (demo) { <p class="hint">Демонстрационная оплата. Платёжные реквизиты не нужны.</p> }
        </aside>
      </div>
    </div>
  `,
  styles: [`
    .payment-page { max-width: 970px; margin-inline: 0 auto; }
    .payment-grid { display: grid; grid-template-columns: minmax(0,1.15fr) minmax(0,.85fr); align-items: start; gap: 15px; }
    .amounts { display: flex; gap: 7px; flex-wrap: wrap; }.amounts .active { border-color: #b775ec; background: #512c73; }.wallet-icon { font-size: 2.4rem; color: var(--purple); margin-bottom: 12px; }
    .balance { display: block; margin: 3px 0 13px; color: var(--green); font-size: 1.8rem; }.text-link { font-size: .9rem; text-align: center; }
    @media(max-width: 870px) { .payment-grid { grid-template-columns: 1fr; } }
  `],
})
export class PaymentPage {
  readonly user = inject(UserService);
  private readonly wallet = inject(WalletService);
  private readonly router = inject(Router);
  readonly demo = environment.useMock;
  readonly presets = [1000, 3000, 5000, 10000];
  readonly limits = topupLimits;
  readonly amount = new FormControl<number | null>(null, [Validators.required, Validators.min(topupLimits.min), Validators.max(topupLimits.max)]);
  readonly paying = signal(false);
  readonly error = signal('');

  async submit() {
    if (this.paying()) return;
    this.error.set('');
    const amount = this.amount.value;
    if (amount === null || this.amount.invalid || !Number.isSafeInteger(amount)) {
      this.error.set('Введите целую сумму от 500 до 100 000 ₸.');
      return;
    }
    this.paying.set(true);
    this.amount.disable();
    try {
      await this.wallet.topup(amount);
      await this.router.navigate(['/history'], { queryParams: { tab: 'transactions', topped: '1' } });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.paying.set(false);
      this.amount.enable();
    }
  }
}
