import { Injectable, computed, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { User, avatars, passwordHelp, passwordPattern } from '../models/gamezone';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { GameStore } from './game-store';

const levels = [
  { name: 'Новичок', at: 0 }, { name: 'Игрок', at: 5000 }, { name: 'Постоянный игрок', at: 15000 },
  { name: 'Pro', at: 30000 }, { name: 'Legend', at: 60000 },
];

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly auth = inject(AuthService);
  private readonly store = inject(GameStore);
  private readonly api = inject(ApiService);
  readonly profile = this.auth.user;
  readonly level = computed(() => {
    const profile = this.profile();
    if (profile?.level) return profile.level;
    const amount = profile?.totalTopups ?? 0;
    const index = Math.max(0, levels.findLastIndex(level => amount >= level.at));
    const next = levels[index + 1]?.at;
    return { number: index + 1, name: levels[index].name, amount, next, percent: next ? Math.min(100, amount / next * 100) : 100 };
  });

  async update(profile: Pick<User, 'nickname' | 'phone' | 'avatar'>) {
    const user = this.auth.requireUser();
    const nickname = profile.nickname.trim();
    const phone = profile.phone.trim();
    if (!nickname || nickname.length > 32) throw new Error('Введите никнейм до 32 символов.');
    const digits = phone.replace(/\D/g, '').length;
    if (phone && (!/^\+?[\d ()-]{7,22}$/.test(phone) || digits < 7 || digits > 15)) {
      throw new Error('Проверьте номер телефона.');
    }
    if (!avatars.some(item => item.id === profile.avatar)) throw new Error('Выберите аватар.');
    const values = { nickname, phone, avatar: profile.avatar };
    if (!environment.useMock) {
      this.auth.setRemoteUser(await this.api.request<User>('PUT', '/users/me', values));
      return;
    }
    await this.store.change(data => {
      const saved = data.users.find(item => item.id === user.id);
      if (!saved) throw new Error('Пользователь не найден.');
      Object.assign(saved, values);
    });
  }

  async changePassword(currentPassword: string, newPassword: string) {
    this.auth.requireUser();
    if (!passwordPattern.test(newPassword)) throw new Error(passwordHelp);
    if (!environment.useMock) {
      await this.api.request('PUT', '/users/me/password', { currentPassword, newPassword });
      return;
    }
    this.auth.changeDemoPassword(currentPassword, newPassword);
  }
}
