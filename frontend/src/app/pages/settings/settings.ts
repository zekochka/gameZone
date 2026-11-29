import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { Avatar, avatars, errorMessage, passwordHelp, passwordPattern, passwordsMatch } from '../../core/models/gamezone';
import { UserService } from '../../core/services/user.service';
import { Icon } from '../../layout/sidebar/sidebar';

@Component({
  imports: [ReactiveFormsModule, Icon],
  templateUrl: './settings.html',
  styles: [`
    .settings-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,310px),1fr)); gap: 15px; align-items: start; max-width: 1040px; }
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    legend { margin-bottom: 8px; font-size: .9rem; }.avatars { display: flex; flex-wrap: wrap; gap: 8px; }
    .avatar-option { display: grid; justify-items: center; gap: 5px; padding: 7px; background: #1f1b2c; border: 1px solid var(--border); border-radius: 9px; font-size: .82rem; }
    .avatar-option.active { border-color: #bb74f1; background: #3b2452; }
    .avatar-option .avatar { width: 45px; height: 45px; }.fields > .button { justify-self: start; }
  `],
})
export class SettingsPage {
  private readonly user = inject(UserService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly initial = this.user.profile();
  readonly avatars = avatars;
  readonly passwordHelp = passwordHelp;
  readonly demo = environment.useMock;
  readonly profile = this.fb.group({
    nickname: [this.initial?.nickname ?? '', [Validators.required, Validators.maxLength(32)]],
    phone: [this.initial?.phone ?? ''],
    avatar: this.fb.control<Avatar>(this.initial?.avatar ?? 'phantom'),
  });
  readonly passwords = this.fb.group({
    current: ['', Validators.required],
    password: ['', [Validators.required, Validators.pattern(passwordPattern)]],
    confirmation: ['', Validators.required],
  }, { validators: passwordsMatch });

  readonly working = signal<'profile' | 'password' | null>(null);
  readonly error = signal('');
  readonly notice = signal('');

  formatPhone(input: HTMLInputElement) {
    const raw = input.value;
    let digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+7') || (digits.length === 11 && /^[78]/.test(digits))) digits = digits.slice(1);
    digits = digits.slice(0, 10);
    const formatted = digits ? '+7 (' + digits.slice(0, 3)
      + (digits.length > 3 ? ')' + digits.slice(3, 6) : '')
      + (digits.length > 6 ? '-' + digits.slice(6, 8) : '')
      + (digits.length > 8 ? '-' + digits.slice(8) : '') : '';
    input.value = formatted;
    this.profile.controls.phone.setValue(formatted);
  }

  async saveProfile() {
    if (this.working()) return;
    if (this.profile.invalid) { this.error.set('Введите никнейм до 32 символов.'); this.notice.set(''); return; }
    const phone = this.profile.controls.phone.value;
    if (phone && phone.replace(/\D/g, '').length !== 11) {
      this.error.set('Введите номер телефона полностью.');
      this.notice.set('');
      return;
    }
    await this.save('profile', async () => {
      await this.user.update(this.profile.getRawValue());
      this.notice.set('Профиль сохранён.');
    });
  }

  async savePassword() {
    if (this.working()) return;
    if (this.passwords.invalid) {
      this.notice.set('');
      this.error.set(this.passwords.hasError('mismatch') ? 'Пароли не совпадают.' : 'Заполните все поля и проверьте требования к паролю.');
      return;
    }
    await this.save('password', async () => {
      const { current, password } = this.passwords.getRawValue();
      await this.user.changePassword(current, password);
      this.passwords.reset();
      this.notice.set('Пароль изменён.');
    });
  }

  private async save(section: 'profile' | 'password', action: () => Promise<void>) {
    this.working.set(section);
    this.error.set('');
    this.notice.set('');
    try { await action(); } catch (error) { this.error.set(errorMessage(error)); }
    finally { this.working.set(null); }
  }
}
