import type { AbstractControl } from '@angular/forms';

export type Role = 'Admin' | 'User';
export type Avatar = 'phantom' | 'nova' | 'volt';
export type BookingStatus = 'reserved' | 'active' | 'completed' | 'cancelled';
export type TransactionType = 'topup' | 'payment' | 'refund';

export interface User {
  id: string;
  login: string;
  nickname: string;
  role: Role;
  avatar: Avatar;
  phone: string;
  balance: number;
  totalTopups: number;
}

export interface Computer {
  id: number;
  name: string;
  cpu: string;
  gpu: string;
  ram: string;
  monitor: string;
  blocked: boolean;
  busyUntil?: string;
  occupiedIntervals?: TimeInterval[];
}

export interface TimeInterval {
  startsAt: string;
  endsAt: string;
}

export interface Booking extends TimeInterval {
  id: string;
  computerId: number;
  userId: string;
  tariffId: string;
  tariffName: string;
  cost: number;
  status: BookingStatus;
}

export interface Tariff {
  id: string;
  name: string;
  hours: number;
  fixedStart?: string;
  weekdayPrice: number;
  weekendPrice: number;
}

export interface Transaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  createdAt: string;
  description: string;
}

export interface BookingSlot {
  date: string;
  time: string;
  tariffId: string;
}

export interface BookingQuote extends TimeInterval {
  cost: number;
  tariff: Tariff;
}

export interface AdminStatistics {
  total: number;
  free: number;
  busy: number;
  blocked: number;
  revenue: number;
}

export const passwordPattern = /^(?=.*\p{Lu})(?=.*\d)(?=.*[^\p{L}\p{N}\s]).{8,}$/u;
export const passwordHelp = 'Минимум 8 символов, заглавная буква, цифра и спецсимвол.';

export function passwordsMatch(control: AbstractControl) {
  return control.get('password')?.value === control.get('confirmation')?.value ? null : { mismatch: true };
}
export const avatars: { id: Avatar; label: string }[] = [
  { id: 'phantom', label: 'Фантом' }, { id: 'nova', label: 'Нова' }, { id: 'volt', label: 'Вольт' },
];

export const bookingLabels: Record<BookingStatus, string> = {
  reserved: 'Забронирован', active: 'Активен', completed: 'Завершён', cancelled: 'Отменён',
};

export const hourMs = 3_600_000;

export function computerName(id: number) {
  return 'PC' + String(id).padStart(2, '0');
}

export function withCurrentStatus(booking: Booking, now: number): Booking {
  if (booking.status === 'cancelled' || booking.status === 'completed') return booking;
  const status = now >= Date.parse(booking.endsAt) ? 'completed'
    : now >= Date.parse(booking.startsAt) ? 'active' : 'reserved';
  return status === booking.status ? booking : { ...booking, status };
}

export function localDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function localTime(date: Date) {
  return [date.getHours(), date.getMinutes()].map(value => String(value).padStart(2, '0')).join(':');
}

export function priceFor(tariff: Tariff, date: Date) {
  return date.getDay() === 0 || date.getDay() === 6 ? tariff.weekendPrice : tariff.weekdayPrice;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Не удалось выполнить операцию. Попробуйте ещё раз.';
}
