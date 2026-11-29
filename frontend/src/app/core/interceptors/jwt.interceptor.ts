import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

export const jwtInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const api = environment.apiUrl.replace(/\/$/, '') + '/';
  const token = auth.token();
  const path = request.url.slice(api.length);
  const anonymous = path === 'auth/login' || path === 'auth/register' || path === 'tariffs' && request.method === 'GET';
  if (!token || !request.url.startsWith(api) || anonymous) return next(request);
  return next(request.clone({ setHeaders: { Authorization: 'Bearer ' + token } })).pipe(
    tap({ error: (error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) auth.expireSession(token);
    } }),
  );
};
