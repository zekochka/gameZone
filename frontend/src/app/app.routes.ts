import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard, playerGuard } from './core/guards/game.guards';
import { Shell } from './layout/sidebar/sidebar';

export const routes: Routes = [
  { path: 'login', title: 'Вход · GameZone', canActivate: [guestGuard], loadComponent: () => import('./pages/auth/auth').then(m => m.LoginPage) },
  { path: 'register', title: 'Регистрация · GameZone', canActivate: [guestGuard], loadComponent: () => import('./pages/auth/auth').then(m => m.RegisterPage) },
  { path: '', component: Shell, canActivate: [authGuard], canActivateChild: [authGuard], children: [
    { path: '', pathMatch: 'full', redirectTo: 'booking' },
    { path: 'home', title: 'Главная · GameZone', loadComponent: () => import('./pages/home/home').then(m => m.HomePage) },
    { path: 'booking', title: 'Бронь · GameZone', loadComponent: () => import('./pages/booking/booking').then(m => m.BookingPage) },
    { path: 'history', title: 'История · GameZone', canActivate: [playerGuard], loadComponent: () => import('./pages/history/history').then(m => m.HistoryPage) },
    { path: 'settings', title: 'Настройки · GameZone', loadComponent: () => import('./pages/settings/settings').then(m => m.SettingsPage) },
    { path: 'payment', title: 'GameZone Pay', canActivate: [playerGuard], loadComponent: () => import('./pages/payment/payment').then(m => m.PaymentPage) },
    { path: 'admin', title: 'Управление · GameZone', canActivate: [adminGuard], loadComponent: () => import('./pages/admin/admin').then(m => m.AdminPage) },
  ] },
  { path: '**', redirectTo: '' },
];
