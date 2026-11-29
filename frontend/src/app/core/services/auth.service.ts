import { Injectable, computed, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { User, passwordHelp, passwordPattern } from '../models/gamezone';
import { ApiService } from './api.service';
import { demoAccounts } from './demo-data';
import { GameStore } from './game-store';

interface AuthResponse { token: string; user: User; }

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly store = inject(GameStore);
  private readonly userId = signal(sessionStorage.getItem('gamezone.demo.user'));
  private readonly remoteUser = signal<User | null>(null);
  private readonly jwt = signal(environment.useMock ? null : sessionStorage.getItem('gamezone.jwt'));
  private readonly demoPasswords = new Map(Object.entries(demoAccounts));
  readonly token = this.jwt.asReadonly();
  readonly user = computed(() => environment.useMock
    ? this.store.state().users.find(user => user.id === this.userId()) ?? null
    : this.remoteUser());
  readonly isAdmin = computed(() => this.user()?.role === 'Admin');
  private restoreOperation?: Promise<void>;

  restore() {
    if (environment.useMock || !this.jwt() || this.remoteUser()) return Promise.resolve();
    return this.restoreOperation ??= this.refresh().catch(() => this.logout()).finally(() => {
      this.restoreOperation = undefined;
    });
  }

  async refresh() {
    if (environment.useMock) return;
    const token = this.jwt();
    if (!token) return;
    const user = await this.api.request<User>('GET', '/auth/me');
    if (this.jwt() === token) this.remoteUser.set(user);
  }

  async login(login: string, password: string) {
    login = login.trim().toLowerCase();
    if (!environment.useMock) {
      this.setSession(await this.api.request<AuthResponse>('POST', '/auth/login', { login, password }));
      return;
    }
    const user = this.store.state().users.find(item => item.login.toLowerCase() === login);
    if (!user || this.demoPasswords.get(login) !== password) throw new Error('Неверный логин или пароль.');
    this.setDemoSession(user.id);
  }

  async register(login: string, nickname: string, password: string) {
    login = login.trim().toLowerCase();
    nickname = nickname.trim();
    if (!login || !nickname) throw new Error('Заполните логин и никнейм.');
    if (!passwordPattern.test(password)) throw new Error(passwordHelp);
    if (!environment.useMock) {
      this.setSession(await this.api.request<AuthResponse>('POST', '/auth/register', { login, nickname, password }));
      return;
    }
    const user = await this.store.change(data => {
      if (data.users.some(item => item.login.toLowerCase() === login)) throw new Error('Этот логин уже занят.');
      const created: User = { id: crypto.randomUUID(), login, nickname, role: 'User', avatar: 'phantom', phone: '', balance: 0, totalTopups: 0 };
      data.users.push(created);
      return created;
    });
    this.demoPasswords.set(login, password);
    this.setDemoSession(user.id);
  }

  changeDemoPassword(current: string, next: string) {
    const login = this.requireUser().login.toLowerCase();
    if (this.demoPasswords.get(login) !== current) throw new Error('Текущий пароль указан неверно.');
    this.demoPasswords.set(login, next);
  }

  setRemoteUser(user: User) {
    this.remoteUser.set(user);
  }

  requireUser() {
    const user = this.user();
    if (!user) throw new Error('Войдите в аккаунт.');
    return user;
  }

  requireAdmin() {
    if (!this.isAdmin()) throw new Error('Доступно администратору.');
  }

  logout() {
    this.userId.set(null);
    this.jwt.set(null);
    this.remoteUser.set(null);
    sessionStorage.removeItem('gamezone.demo.user');
    sessionStorage.removeItem('gamezone.jwt');
  }

  private setDemoSession(id: string) {
    sessionStorage.setItem('gamezone.demo.user', id);
    this.userId.set(id);
  }

  private setSession(session: AuthResponse) {
    sessionStorage.setItem('gamezone.jwt', session.token);
    this.jwt.set(session.token);
    this.remoteUser.set(session.user);
  }
}
