import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';

function afterRestore(check: (auth: AuthService, router: Router) => boolean | UrlTree): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    try {
      await auth.restore();
    } catch {
      return false;
    }
    return check(auth, router);
  };
}

export const authGuard = afterRestore((auth, router) =>
  auth.state() === 'Authenticated' ? true : router.createUrlTree(['/register']));

export const bookingGuard = afterRestore((auth, router) =>
  auth.state() === 'Authenticated' ? true : router.createUrlTree(['/login']));

export const guestGuard = afterRestore((auth, router) =>
  auth.state() === 'Authenticated' ? router.createUrlTree(['/home']) : true);

export const adminGuard = afterRestore((auth, router) =>
  auth.isAdmin() ? true : router.createUrlTree(['/booking']));

export const playerGuard = afterRestore((auth, router) =>
  auth.isAdmin() ? router.createUrlTree(['/booking']) : true);
