import { Booking, Computer, Tariff, Transaction, User, computerName, hourMs } from '../models/gamezone';

export interface DemoData {
  users: User[];
  computers: Computer[];
  bookings: Booking[];
  tariffs: Tariff[];
  transactions: Transaction[];
}

export const demoAccounts = {
  player: 'Test123!',
  admin: 'Test123!',
};

export function createDemoData(): DemoData {
  const now = Date.now();
  const at = (hours: number) => new Date(now + hours * hourMs).toISOString();
  const tariffs: Tariff[] = [
    { id: 'hour', name: '1 час', hours: 1, weekdayPrice: 800, weekendPrice: 1000 },
    { id: 'three', name: '2+1 (3 часа)', hours: 3, weekdayPrice: 1600, weekendPrice: 2000 },
    { id: 'five', name: '3+2 (5 часов)', hours: 5, weekdayPrice: 2400, weekendPrice: 3000 },
    { id: 'day', name: 'День · 08:00–18:00', hours: 10, fixedStart: '08:00', weekdayPrice: 4000, weekendPrice: 5000 },
    { id: 'night', name: 'Ночь · 22:00–08:00', hours: 10, fixedStart: '22:00', weekdayPrice: 3500, weekendPrice: 4500 },
  ];
  const bookings: Booking[] = [
    { id: 'demo-past', computerId: 4, userId: 'player', tariffId: 'hour', tariffName: '1 час', startsAt: at(-25), endsAt: at(-24), cost: 800, status: 'completed' },
    ...[2, 8, 14, 19, 27].map((computerId, i): Booking => ({
      id: 'demo-active-' + computerId, computerId, userId: i === 0 ? 'player' : 'guest',
      tariffId: 'three', tariffName: '2+1 (3 часа)', startsAt: at(-1 + i / 10), endsAt: at(2 + i / 10), cost: 1600, status: 'active',
    })),
    { id: 'demo-next', computerId: 2, userId: 'guest', tariffId: 'hour', tariffName: '1 час', startsAt: at(4), endsAt: at(5), cost: 800, status: 'reserved' },
  ];
  const transactions: Transaction[] = [
    { id: 'demo-topup', userId: 'player', type: 'topup', amount: 8000, createdAt: at(-26), description: 'Пополнение баланса' },
    { id: 'demo-guest-topup', userId: 'guest', type: 'topup', amount: 20000, createdAt: at(-26), description: 'Пополнение баланса' },
    ...bookings.map((booking): Transaction => ({
      id: 'pay-' + booking.id, userId: booking.userId, type: 'payment', amount: -booking.cost,
      createdAt: booking.status === 'reserved' ? at(-0.5) : booking.startsAt, description: 'Бронирование ' + computerName(booking.computerId),
    })),
  ];
  return {
    tariffs, bookings, transactions,
    users: [
      { id: 'player', login: 'player', nickname: 'Player01', role: 'User', avatar: 'phantom', phone: '', balance: 5600, totalTopups: 8000 },
      { id: 'guest', login: 'guest', nickname: 'NeoPlayer', role: 'User', avatar: 'volt', phone: '', balance: 12800, totalTopups: 20000 },
      { id: 'admin', login: 'admin', nickname: 'admin', role: 'Admin', avatar: 'nova', phone: '', balance: 0, totalTopups: 0 },
    ],
    computers: Array.from({ length: 30 }, (_, index) => ({
      id: index + 1, name: computerName(index + 1), cpu: 'Intel Core i5-13400F',
      gpu: 'NVIDIA GeForce RTX 4060', ram: '32 ГБ DDR4', monitor: '24″ · 165 Гц', blocked: index === 29,
      status: index === 29 ? 'Blocked' : 'Available',
    })),
  };
}
