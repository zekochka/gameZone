import { Component, effect, inject, signal, untracked } from '@angular/core';
import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { Router, RouterOutlet, provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { routes } from './app/app.routes';
import { jwtInterceptor } from './app/core/interceptors/jwt.interceptor';
import { AuthService } from './app/core/services/auth.service';
import { BookingService } from './app/core/services/booking.service';

@Component({
  selector: 'gz-app',
  imports: [RouterOutlet],
  template: `
    @if (auth.state() !== 'Loading') {
      <router-outlet />
    } @else {
      <main class="page section">
        @if (connectionError()) {
          <p role="alert">Не удалось проверить сессию. Проверьте подключение к серверу.</p>
          <button type="button" class="button" (click)="initialize()">Повторить</button>
        } @else { <p role="status">Проверяем сессию…</p> }
      </main>
    }
  `,
})
class App {
  readonly auth = inject(AuthService);
  private readonly bookings = inject(BookingService);
  private readonly router = inject(Router);
  readonly connectionError = signal(false);
  private navigationStarted = false;

  constructor() {
    effect(() => {
      if (this.auth.state() === 'Loading') {
        const token = this.auth.token();
        untracked(() => void this.initialize(token));
      } else if (!this.navigationStarted) {
        this.navigationStarted = true;
        untracked(() => this.router.initialNavigation());
      }
    });
  }

  async initialize(token = this.auth.token()) {
    this.connectionError.set(false);
    try {
      await this.auth.restore();
    } catch {
      if (this.auth.token() === token) this.connectionError.set(true);
      return;
    }
    if (this.auth.token() === token && this.auth.state() === 'Authenticated') {
      const load = this.auth.isAdmin() ? this.bookings.refreshAll() : this.bookings.refreshMine();
      void load.catch(() => {});
    }
  }
}

bootstrapApplication(App, { providers: [
  provideRouter(routes, withDisabledInitialNavigation()),
  provideHttpClient(withInterceptors([jwtInterceptor])),
  { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: '+0500' } },
] }).catch(error => console.error(error));
