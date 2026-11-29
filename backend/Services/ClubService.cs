using System.Globalization;
using GameZone.Data;
using GameZone.DTOs;
using GameZone.Models;
using Microsoft.EntityFrameworkCore;

namespace GameZone.Services;

public sealed class ClubService(ClubDb db, TimeProvider clock)
{
    private static readonly TimeSpan ClubOffset = TimeSpan.FromHours(5);
    private const long MaxSafeMoney = 9_007_199_254_740_991;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IQueryable<Booking> OpenBookings => db.Bookings.Where(x =>
        x.Status != BookingStatus.Completed && x.Status != BookingStatus.Cancelled);

    public async Task<IReadOnlyList<ComputerDto>> Computers(int? id, CancellationToken ct)
    {
        var now = Now;
        var computers = await db.Computers.AsNoTracking()
            .Where(x => id == null || x.Id == id).OrderBy(x => x.Id).ToListAsync(ct);
        var bookings = (await OpenBookings.AsNoTracking()
            .Where(x => x.EndTime > now && (id == null || x.ComputerId == id))
            .OrderBy(x => x.StartTime).ToListAsync(ct)).ToLookup(x => x.ComputerId);
        return computers.Select(x => ComputerView(x, bookings[x.Id], now)).ToArray();
    }

    public async Task<ComputerDto> Computer(int id, CancellationToken ct) =>
        (await Computers(id, ct)).SingleOrDefault() ?? throw ApiError.Missing("Компьютер не найден.");

    public Task<ComputerDto> Block(int id, BlockRequest request, CancellationToken ct) =>
        db.WriteAsync(async () =>
        {
            var blocked = request.Blocked ?? throw ApiError.Invalid("Укажите состояние блокировки.");
            var computer = await db.Computers.SingleOrDefaultAsync(x => x.Id == id, ct)
                ?? throw ApiError.Missing("Компьютер не найден.");
            var now = Now;
            var bookings = await OpenBookings.Where(x => x.ComputerId == id && x.EndTime > now)
                .OrderBy(x => x.StartTime).ToListAsync(ct);
            computer.IsBlocked = blocked;
            return ComputerView(computer, bookings, now);
        }, ct);

    public async Task<IReadOnlyList<BookingDto>> Bookings(Guid? userId, CancellationToken ct)
    {
        var now = Now;
        var query = db.Bookings.AsNoTracking();
        if (userId is null)
        {
            var entries = await (from booking in query
                                 join user in db.Users.AsNoTracking() on booking.UserId equals user.Id
                                 orderby booking.StartTime descending
                                 select new { Booking = booking, booking.Tariff, user.Nickname }).ToListAsync(ct);
            return entries.Select(x => BookingView(x.Booking, x.Tariff, now, x.Nickname)).ToArray();
        }

        var bookings = await query.Include(x => x.Tariff).Where(x => x.UserId == userId)
            .OrderByDescending(x => x.StartTime).ToListAsync(ct);
        return bookings.Select(x => BookingView(x, x.Tariff, now)).ToArray();
    }

    public Task<IReadOnlyList<BookingDto>> Checkout(Guid userId, CheckoutRequest request, CancellationToken ct)
    {
        if (request.ComputerIds.Length is < 1 or > 30 || request.ComputerIds.Distinct().Count() != request.ComputerIds.Length)
            throw ApiError.Invalid("Выберите от 1 до 30 разных компьютеров.");
        if (!DateOnly.TryParseExact(request.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            || !TimeOnly.TryParseExact(request.Time, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)
            || date.Year is < 2000 or >= 9999)
            throw ApiError.Invalid("Проверьте дату и время начала.");

        return db.WriteAsync<IReadOnlyList<BookingDto>>(async () =>
        {
            var now = Now;
            var tariff = await FindTariff(request.TariffId, ct);
            var starts = tariff.StartHour ?? time;
            var start = ClubTime(date, starts);
            var end = tariff.EndHour is { } fixedEnd
                ? ClubTime(fixedEnd <= starts ? date.AddDays(1) : date, fixedEnd)
                : start.AddMinutes(tariff.DurationMinutes);
            if (start <= now) throw ApiError.Invalid("Выберите дату и время в будущем.");

            var ids = request.ComputerIds;
            var computers = await db.Computers.Where(x => ids.Contains(x.Id)).ToListAsync(ct);
            if (computers.Count != ids.Length) throw ApiError.Missing("Один или несколько компьютеров не найдены.");
            if (computers.FirstOrDefault(x => x.IsBlocked) is { } blocked)
                throw ApiError.Conflict($"Компьютер {blocked.Number} заблокирован.");
            var conflict = await Overlaps(start, end).Where(x => ids.Contains(x.ComputerId)).FirstOrDefaultAsync(ct);
            if (conflict is not null) throw ApiError.Conflict($"PC{conflict.ComputerId:00} занят в выбранное время.");

            var user = await FindUser(userId, ct);
            var price = Price(tariff, start);
            var total = price * ids.Length;
            if (user.Balance < total) throw ApiError.Conflict("Недостаточно средств на балансе.");

            var group = Guid.NewGuid();
            var created = new List<BookingDto>(ids.Length);
            foreach (var computer in computers)
            {
                var booking = new Booking
                {
                    GroupId = group, UserId = userId, ComputerId = computer.Id, TariffId = tariff.Id,
                    StartTime = start, EndTime = end, TotalPrice = price, Status = BookingStatus.Reserved, CreatedAt = now
                };
                db.Bookings.Add(booking);
                MoveFunds(user, -price, TransactionType.Payment, $"Бронирование {computer.Number}", now, booking.Id);
                created.Add(BookingView(booking, tariff, now));
            }
            return created;
        }, ct);
    }

    public Task<BookingDto> Cancel(Guid? ownerId, Guid id, CancellationToken ct) =>
        db.WriteAsync(async () =>
        {
            var booking = await db.Bookings.Include(x => x.Tariff)
                .SingleOrDefaultAsync(x => x.Id == id && (ownerId == null || x.UserId == ownerId), ct)
                ?? throw ApiError.Missing("Бронирование не найдено.");
            var now = Now;
            if (Status(booking, now) != BookingStatus.Reserved)
                throw ApiError.Conflict("Отмена доступна только до начала бронирования.");

            var user = await FindUser(booking.UserId, ct);
            booking.Status = BookingStatus.Cancelled;
            MoveFunds(user, booking.TotalPrice, TransactionType.Refund, $"Отмена брони PC{booking.ComputerId:00}", now, booking.Id);
            return BookingView(booking, booking.Tariff, now);
        }, ct);

    public Task<BookingDto> Extend(Guid id, int hours, CancellationToken ct)
    {
        if (hours is < 1 or > 24) throw ApiError.Invalid("Укажите от 1 до 24 часов.");
        return db.WriteAsync(async () =>
        {
            var booking = await FindBooking(id, ct);
            var now = Now;
            if (Status(booking, now) != BookingStatus.Active) throw ApiError.Conflict("Продлить можно только активный сеанс.");
            if (await db.Computers.AnyAsync(x => x.Id == booking.ComputerId && x.IsBlocked, ct))
                throw ApiError.Conflict("Компьютер заблокирован. Разблокируйте его перед продлением.");
            var start = Utc(booking.EndTime);
            var end = start.AddHours(hours);
            if (await Overlaps(start, end).AnyAsync(x => x.ComputerId == booking.ComputerId && x.Id != id, ct))
                throw ApiError.Conflict("Продление пересекается со следующей бронью.");

            var hourly = await FindTariff("hour", ct);
            long cost = 0;
            for (var hour = 0; hour < hours; hour++) cost += Price(hourly, start.AddHours(hour));
            var user = await FindUser(booking.UserId, ct);
            if (user.Balance < cost) throw ApiError.Conflict("Недостаточно средств на балансе игрока.");
            MoveFunds(user, -cost, TransactionType.Payment, $"Продление сеанса PC{booking.ComputerId:00}", now, booking.Id);
            booking.EndTime = end;
            booking.TotalPrice += cost;
            booking.Status = BookingStatus.Active;
            return BookingView(booking, booking.Tariff, now);
        }, ct);
    }

    public Task<BookingDto> Complete(Guid id, CancellationToken ct) =>
        db.WriteAsync(async () =>
        {
            var booking = await FindBooking(id, ct);
            var now = Now;
            if (Status(booking, now) != BookingStatus.Active) throw ApiError.Conflict("Завершить можно только активный сеанс.");
            booking.EndTime = now > booking.StartTime ? now : Utc(booking.StartTime).AddTicks(1);
            booking.Status = BookingStatus.Completed;
            return BookingView(booking, booking.Tariff, now);
        }, ct);

    public Task<UserDto> Topup(Guid userId, TopupRequest request, CancellationToken ct)
    {
        if (request.Amount is < 500 or > 100_000) throw ApiError.Invalid("Введите целую сумму от 500 до 100 000 ₸.");
        if (request.RequestId == Guid.Empty) throw ApiError.Invalid("Укажите идентификатор платежа.");
        return db.WriteAsync(async () =>
        {
            var user = await FindUser(userId, ct);
            var existing = await db.Transactions.SingleOrDefaultAsync(x =>
                x.UserId == userId && x.PaymentKey == request.RequestId, ct);
            if (existing is not null)
            {
                if (existing.Amount != request.Amount) throw ApiError.Conflict("Платёж с этим идентификатором уже зарегистрирован.");
                return IdentityService.Profile(user);
            }

            if (user.TotalDeposited > MaxSafeMoney - request.Amount) throw ApiError.Conflict("Достигнут лимит клубного кошелька.");
            user.TotalDeposited += request.Amount;
            MoveFunds(user, request.Amount, TransactionType.Deposit, "Пополнение баланса", Now, paymentKey: request.RequestId);
            return IdentityService.Profile(user);
        }, ct);
    }

    public async Task<IReadOnlyList<TransactionDto>> Transactions(Guid userId, CancellationToken ct)
    {
        var transactions = await db.Transactions.AsNoTracking().Where(x => x.UserId == userId)
            .OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
        return transactions.Select(x => new TransactionDto(x.Id, x.UserId, x.BookingId,
            x.Type == TransactionType.Deposit ? "topup" : x.Type.ToString().ToLowerInvariant(), x.Amount,
            Utc(x.CreatedAt), x.Description)).ToArray();
    }

    public async Task<IReadOnlyList<TariffDto>> Tariffs(CancellationToken ct)
    {
        var tariffs = await db.Tariffs.AsNoTracking().OrderBy(x => x.DurationMinutes).ThenBy(x => x.StartHour).ToListAsync(ct);
        return tariffs.Select(TariffView).ToArray();
    }

    public Task<TariffDto> UpdateTariff(string id, TariffRequest request, CancellationToken ct)
    {
        if (request.WeekdayPrice is < 1 or > int.MaxValue || request.WeekendPrice is < 1 or > int.MaxValue)
            throw ApiError.Invalid("Укажите положительные целые цены до 2 147 483 647 ₸.");
        return db.WriteAsync(async () =>
        {
            var tariff = await FindTariff(id, ct);
            tariff.WeekdayPrice = request.WeekdayPrice;
            tariff.WeekendPrice = request.WeekendPrice;
            return TariffView(tariff);
        }, ct);
    }

    public async Task<IReadOnlyList<UserDto>> Users(CancellationToken ct)
    {
        var users = await db.Users.AsNoTracking().OrderBy(x => x.Username).ToListAsync(ct);
        return users.Select(IdentityService.Profile).ToArray();
    }

    public async Task<StatisticsDto> Statistics(CancellationToken ct)
    {
        var now = Now;
        var active = OpenBookings.Where(x => x.StartTime <= now && x.EndTime > now);
        var computers = await db.Computers.AsNoTracking()
            .Select(x => new { x.IsBlocked, IsBusy = active.Any(booking => booking.ComputerId == x.Id) })
            .ToListAsync(ct);
        var blocked = computers.Count(x => x.IsBlocked);
        var busy = computers.Count(x => !x.IsBlocked && x.IsBusy);
        var revenue = await db.Transactions.Where(x => x.Type != TransactionType.Deposit).SumAsync(x => -x.Amount, ct);
        var userCount = await db.Users.CountAsync(ct);
        var activeCount = computers.Count(x => x.IsBusy);
        return new(computers.Count, computers.Count - blocked - busy, busy, blocked, userCount, activeCount, revenue);
    }

    private IQueryable<Booking> Overlaps(DateTime start, DateTime end) =>
        OpenBookings.Where(x => x.StartTime < end && start < x.EndTime);

    private async Task<Booking> FindBooking(Guid id, CancellationToken ct) =>
        await db.Bookings.Include(x => x.Tariff).SingleOrDefaultAsync(x => x.Id == id, ct)
        ?? throw ApiError.Missing("Бронирование не найдено.");

    private async Task<User> FindUser(Guid id, CancellationToken ct) =>
        await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiError.Missing("Пользователь не найден.");

    private async Task<Tariff> FindTariff(string id, CancellationToken ct) =>
        await db.Tariffs.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiError.Missing("Тариф не найден.");

    private void MoveFunds(User user, long amount, TransactionType type, string description, DateTime now,
        Guid? bookingId = null, Guid? paymentKey = null)
    {
        user.Balance += amount;
        db.Transactions.Add(new Transaction
        {
            UserId = user.Id, BookingId = bookingId, PaymentKey = paymentKey,
            Type = type, Amount = amount, Description = description, CreatedAt = now
        });
    }

    private static ComputerDto ComputerView(Computer computer, IEnumerable<Booking> bookings, DateTime now)
    {
        var intervals = bookings.Select(x => new IntervalDto(Utc(x.StartTime), Utc(x.EndTime))).ToArray();
        var end = intervals.FirstOrDefault(x => x.StartsAt <= now && now < x.EndsAt)?.EndsAt;
        var status = computer.IsBlocked ? "Blocked"
            : end.HasValue ? "Occupied"
            : intervals.Any(x => x.StartsAt > now) ? "Reserved"
            : "Available";
        return new(computer.Id, computer.Number, computer.Processor, computer.GraphicsCard, computer.Ram,
            computer.Monitor, computer.IsBlocked, computer.PositionX, computer.PositionY, status, end, intervals,
            computer.IsBlocked && intervals.Length > 0);
    }

    private static BookingStatus Status(Booking booking, DateTime now) =>
        booking.Status is BookingStatus.Cancelled or BookingStatus.Completed ? booking.Status :
        now >= booking.EndTime ? BookingStatus.Completed :
        now >= booking.StartTime ? BookingStatus.Active : BookingStatus.Reserved;

    private static BookingDto BookingView(Booking booking, Tariff tariff, DateTime now, string? nickname = null) =>
        new(booking.Id, booking.GroupId, booking.ComputerId, booking.UserId, booking.TariffId, tariff.Name,
            booking.TotalPrice, Status(booking, now).ToString().ToLowerInvariant(), Utc(booking.StartTime), Utc(booking.EndTime), nickname);

    private static TariffDto TariffView(Tariff tariff) =>
        new(tariff.Id, tariff.Name, tariff.DurationMinutes / 60m, tariff.StartHour?.ToString("HH:mm", CultureInfo.InvariantCulture),
            tariff.WeekdayPrice, tariff.WeekendPrice);

    private static DateTime Utc(DateTime time) => DateTime.SpecifyKind(time, DateTimeKind.Utc);
    private static DateTime ClubTime(DateOnly date, TimeOnly time) => new DateTimeOffset(date.ToDateTime(time), ClubOffset).UtcDateTime;
    private static long Price(Tariff tariff, DateTime utc) => utc.Add(ClubOffset).DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday
        ? tariff.WeekendPrice : tariff.WeekdayPrice;
}
