import { Component, Pipe, PipeTransform, inject, input, signal, viewChild, ElementRef } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/services/auth.service';
import { UserService } from '../../core/services/user.service';

@Component({
  selector: 'gz-icon',
  template: `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><use [attr.href]="'assets/icons.svg#' + name()" /></svg>`,
  styles: [':host { display: inline-grid; width: 1em; height: 1em; flex: none; vertical-align: middle } svg { width: 100%; height: 100%; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round }'],
})
export class Icon {
  readonly name = input.required<string>();
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  private readonly format = new Intl.NumberFormat('ru-RU');
  transform(value: number) { return this.format.format(value) + ' ₸'; }
}

@Component({
  selector: 'gz-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, MoneyPipe],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  host: {
    '[class.public-layout]': 'auth.state() === "Guest"',
    '[class.redirecting]': 'auth.state() === "Loading" || (auth.state() === "Guest" && activePage() !== "home")',
  },
})
export class Shell {
  readonly auth = inject(AuthService);
  readonly user = inject(UserService);
  private readonly router = inject(Router);
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  readonly activePage = signal('');
  readonly links = [
    { label: 'Главная', icon: 'home', path: '/home' },
    { label: 'Бронь', icon: 'calendar', path: '/booking' },
    { label: 'История', icon: 'clock', path: '/history', playerOnly: true },
    { label: 'Чат-бот', icon: 'message', path: '/chat', playerOnly: true },
    { label: 'Настройки', icon: 'settings', path: '/settings' },
  ];

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationEnd) this.content()?.nativeElement.scrollTo(0, 0);
    });
  }

  logout() {
    this.auth.logout();
  }
}
