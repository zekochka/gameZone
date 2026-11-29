import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { User, passwordHelp, passwordPattern } from '../models/gamezone';
import { ApiService } from './api.service';
import { demoAccounts } from './demo-data';
import { GameStore } from './game-store';

interface AuthResponse { token: string; user: User; }
type AuthState = 'Loading' | 'Authenticated' | 'Guest';
const jwtKey = 'gamezone.jwt';

function readInitialToken() {
  if (environment.useMock) return null;
  const stored = localStorage.getItem(jwtKey);
  const legacy = sessionStorage.getItem(jwtKey);
  if (!stored && legacy) localStorage.setItem(jwtKey, legacy);
  if (legacy) sessionStorage.removeItem(jwtKey);
  return stored || legacy;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly store = inject(GameStore);
  private readonly userId = signal(sessionStorage.getItem('gamezone.demo.user'));
  private readonly remoteUser = signal<User | null>(null);
  private readonly jwt = signal(readInitialToken());
  private readonly demoPasswords = new Map(Object.entries(demoAccounts));
  readonly token = this.jwt.asReadonly();
  readonly user = computed(() => environment.useMock
    ? this.store.state().users.find(user => user.id === this.userId()) ?? null
    : this.remoteUser());
  readonly state = computed<AuthState>(() => this.user() ? 'Authenticated' : this.jwt() ? 'Loading' : 'Guest');
  readonly isAdmin = computed(() => this.user()?.role === 'Admin');
  private restoreOperation?: { token: string; promise: Promise<void> };
  private homeAfterRestore = false;
  private expiryTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (environment.useMock) return;
    const token = this.jwt();
    if (token) this.scheduleExpiry(token);
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === jwtKey || event.key === null)) {
        this.syncStoredSession();
      }
    };
    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('storage', onStorage);
      clearTimeout(this.expiryTimer);
    });
  }

  async restore() {
    while (this.state() === 'Loading') {
      const token = this.jwt()!;
      const operation = this.restoreOperation?.token === token
        ? this.restoreOperation : { token, promise: this.refresh() };
      this.restoreOperation = operation;
      try {
        await operation.promise;
      } catch (error) {
        if (this.jwt() === token && this.state() === 'Loading') throw error;
      } finally {
        if (this.restoreOperation === operation) this.restoreOperation = undefined;
      }
    }
  }

  async refresh() {
    if (environment.useMock) return;
    const token = this.jwt();
    if (!token) return;
    const user = await this.api.request<User>('GET', '/auth/me');
    if (this.jwt() !== token) return;
    if (localStorage.getItem(jwtKey) !== token) {
      this.syncStoredSession();
      return;
    }
    if (this.homeAfterRestore) {
      this.homeAfterRestore = false;
      await this.goHome();
      if (this.jwt() !== token) return;
    }
    this.remoteUser.set(user);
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
    if (this.jwt() && this.remoteUser()?.id === user.id) this.remoteUser.set(user);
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
    if (!environment.useMock) localStorage.removeItem(jwtKey);
    sessionStorage.removeItem('gamezone.demo.user');
    this.userId.set(null);
    this.useToken(null);
    void this.goHome();
  }

  expireSession(token: string) {
    if (this.jwt() !== token) return;
    if (localStorage.getItem(jwtKey) === token) this.logout();
    else this.syncStoredSession();
  }

  private syncStoredSession() {
    const token = localStorage.getItem(jwtKey);
    if (this.jwt() === token) return;
    this.useToken(token, null, !!token);
    if (!token) void this.goHome();
  }

  private useToken(token: string | null, user: User | null = null, homeAfterRestore = false) {
    clearTimeout(this.expiryTimer);
    this.homeAfterRestore = homeAfterRestore;
    this.remoteUser.set(user);
    this.jwt.set(token);
    if (token) this.scheduleExpiry(token);
  }

  private goHome() {
    return this.router.navigateByUrl('/home', { replaceUrl: true });
  }

  private scheduleExpiry(token: string) {
    try {
      const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const expires = Number(JSON.parse(atob(payload)).exp) * 1000;
      if (Number.isFinite(expires)) {
        this.expiryTimer = setTimeout(() => this.expireSession(token), Math.max(0, expires - Date.now()));
      }
    } catch { /* The API will reject a malformed token during restoration. */ }
  }

  private setDemoSession(id: string) {
    sessionStorage.setItem('gamezone.demo.user', id);
    this.userId.set(id);
  }

  private setSession(session: AuthResponse) {
    localStorage.setItem(jwtKey, session.token);
    this.useToken(session.token, session.user);
  }
}
