import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { errorMessage, passwordHelp, passwordPattern, passwordsMatch } from '../../core/models/gamezone';
import { AuthService } from '../../core/services/auth.service';
import { demoAccounts } from '../../core/services/demo-data';
import { Icon } from '../../layout/sidebar/sidebar';

@Component({
  imports: [ReactiveFormsModule, RouterLink, Icon],
  templateUrl: './login.html',
  styleUrl: './auth.css',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly demo = environment.useMock;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required, Validators.maxLength(32)]],
    password: ['', Validators.required],
  });

  fill(login: keyof typeof demoAccounts) {
    this.error.set('');
    this.form.setValue({ login, password: demoAccounts[login] });
  }

  async submit() {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.error.set('Введите логин и пароль.');
      this.form.markAllAsTouched();
      return;
    }
    this.error.set('');
    this.busy.set(true);
    try {
      const { login, password } = this.form.getRawValue();
      await this.auth.login(login, password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      await this.router.navigateByUrl(returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/booking');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  imports: [ReactiveFormsModule, RouterLink, Icon],
  templateUrl: './register.html',
  styleUrl: './auth.css',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly passwordHelp = passwordHelp;
  readonly demo = environment.useMock;
  readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required, Validators.maxLength(32)]],
    nickname: ['', [Validators.required, Validators.maxLength(32)]],
    password: ['', [Validators.required, Validators.pattern(passwordPattern)]],
    confirmation: ['', Validators.required],
  }, { validators: passwordsMatch });

  async submit() {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set(this.form.hasError('mismatch') ? 'Пароли не совпадают.' : 'Проверьте заполнение полей и требования к паролю.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const { login, nickname, password } = this.form.getRawValue();
      await this.auth.register(login, nickname, password);
      await this.router.navigateByUrl('/booking');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
