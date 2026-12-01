import { Routes } from '@angular/router';
import { adminGuard, authGuard, bookingGuard, guestGuard, playerGuard } from './core/guards/game.guards';
import { Shell } from './layout/sidebar/sidebar';

export const routes: Routes = [
  { path: 'login', title: 'Вход · GameZone', canActivate: [guestGuard], loadComponent: () => import('./pages/auth/auth').then(m => m.LoginPage) },
  { path: 'register', title: 'Регистрация · GameZone', canActivate: [guestGuard], loadComponent: () => import('./pages/auth/auth').then(m => m.RegisterPage) },
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: '', component: Shell, children: [
    { path: 'home', title: 'Главная · GameZone', loadComponent: () => import('./pages/home/home').then(m => m.HomePage) },
    { path: 'booking', title: 'Бронь · GameZone', canActivate: [bookingGuard], loadComponent: () => import('./pages/booking/booking').then(m => m.BookingPage) },
    { path: 'history', title: 'История · GameZone', canActivate: [authGuard, playerGuard], loadComponent: () => import('./pages/history/history').then(m => m.HistoryPage) },
    { path: 'chat', title: 'GameZone Assistant', canActivate: [authGuard, playerGuard], loadComponent: () => import('./pages/chat/chat').then(m => m.ChatPage) },
    { path: 'settings', title: 'Настройки · GameZone', canActivate: [authGuard], loadComponent: () => import('./pages/settings/settings').then(m => m.SettingsPage) },
    { path: 'payment', title: 'GameZone Pay', canActivate: [authGuard, playerGuard], loadComponent: () => import('./pages/payment/payment').then(m => m.PaymentPage) },
    { path: 'admin', title: 'Управление · GameZone', canActivate: [authGuard, adminGuard], loadComponent: () => import('./pages/admin/admin').then(m => m.AdminPage) },
    { path: 'support', title: 'Вопросы · GameZone', canActivate: [authGuard, adminGuard], loadComponent: () => import('./pages/support/support').then(m => m.SupportPage) },
  ] },
  { path: '**', redirectTo: 'home' },
];
