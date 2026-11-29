import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from '../services/auth.service';

export const jwtInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthService);
  const api = environment.apiUrl.replace(/\/$/, '') + '/';
  const token = auth.token();
  const anonymous = request.url === api + 'auth/login' || request.url === api + 'auth/register';
  return next(token && request.url.startsWith(api) && !anonymous
    ? request.clone({ setHeaders: { Authorization: 'Bearer ' + token } })
    : request);
};
