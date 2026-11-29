import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { jwtInterceptor } from '../interceptors/jwt.interceptor';
import { User } from '../models/gamezone';
import { AuthService } from './auth.service';

const jwtKey = 'gamezone.jwt';
const profile: User = {
  id: 'player', login: 'player', nickname: 'Игрок', role: 'User', avatar: 'phantom',
  phone: '', balance: 4_200, totalTopups: 5_000,
};

function token() {
  return 'header.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })) + '.signature';
}

describe('GameZone session', () => {
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.removeItem(jwtKey);
    sessionStorage.removeItem(jwtKey);
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl: navigate } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    localStorage.removeItem(jwtKey);
    sessionStorage.removeItem(jwtKey);
  });

  it('restores a stored token on the first request and uses the returned profile', async () => {
    const jwt = token();
    localStorage.setItem(jwtKey, jwt);
    const auth = TestBed.inject(AuthService);

    expect(auth.state()).toBe('Loading');
    const restoration = auth.restore();
    const secondRestoration = auth.restore();
    const request = http.expectOne(environment.apiUrl + '/auth/me');
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer ' + jwt);
    request.flush(profile);
    await Promise.all([restoration, secondRestoration]);

    expect(auth.state()).toBe('Authenticated');
    expect(auth.user()).toEqual(profile);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([403, 500])('keeps the token on HTTP %s and can retry', async status => {
    const jwt = token();
    localStorage.setItem(jwtKey, jwt);
    const auth = TestBed.inject(AuthService);

    const failed = expect(auth.restore()).rejects.toThrow();
    http.expectOne(environment.apiUrl + '/auth/me').flush({}, { status, statusText: 'Test API error' });
    await failed;
    expect(auth.state()).toBe('Loading');
    expect(localStorage.getItem(jwtKey)).toBe(jwt);
    expect(navigate).not.toHaveBeenCalled();

    const retry = auth.restore();
    http.expectOne(environment.apiUrl + '/auth/me').flush(profile);
    await retry;
    expect(auth.state()).toBe('Authenticated');
  });

  it('clears the rejected token and redirects after HTTP 401', async () => {
    localStorage.setItem(jwtKey, token());
    const auth = TestBed.inject(AuthService);

    const restoration = auth.restore();
    http.expectOne(environment.apiUrl + '/auth/me').flush({}, { status: 401, statusText: 'Unauthorized' });
    await restoration;

    expect(auth.state()).toBe('Guest');
    expect(localStorage.getItem(jwtKey)).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/home', { replaceUrl: true });
  });

  it('writes a login to local storage and clears it on explicit logout', async () => {
    const jwt = token();
    const auth = TestBed.inject(AuthService);

    const login = auth.login('Player', 'GameZone!2026');
    const request = http.expectOne(environment.apiUrl + '/auth/login');
    expect(request.request.body).toEqual({ login: 'player', password: 'GameZone!2026' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ token: jwt, user: profile });
    await login;

    expect(auth.state()).toBe('Authenticated');
    expect(localStorage.getItem(jwtKey)).toBe(jwt);
    auth.logout();
    expect(auth.state()).toBe('Guest');
    expect(localStorage.getItem(jwtKey)).toBeNull();
  });
});
