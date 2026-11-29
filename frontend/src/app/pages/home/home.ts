import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/models/gamezone';
import { AuthService } from '../../core/services/auth.service';
import { ComputerService } from '../../core/services/computer.service';
import { TariffService } from '../../core/services/tariff.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [Icon, MoneyPipe, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class HomePage {
  readonly auth = inject(AuthService);
  readonly computers = inject(ComputerService);
  readonly tariffs = inject(TariffService);
  readonly error = signal('');
  constructor() {
    void Promise.all([
      this.tariffs.refresh(),
      ...(this.auth.user() ? [this.computers.refresh()] : []),
    ]).catch(error => this.error.set(errorMessage(error)));
  }
}
