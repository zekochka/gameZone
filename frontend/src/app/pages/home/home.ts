import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/models/gamezone';
import { ComputerService } from '../../core/services/computer.service';
import { TariffService } from '../../core/services/tariff.service';
import { Icon, MoneyPipe } from '../../layout/sidebar/sidebar';

@Component({
  imports: [Icon, MoneyPipe, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class HomePage {
  readonly computers = inject(ComputerService);
  readonly tariffs = inject(TariffService);
  readonly error = signal('');
  constructor() {
    void Promise.all([this.computers.refresh(), this.tariffs.refresh()]).catch(error => this.error.set(errorMessage(error)));
  }
}
