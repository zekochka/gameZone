using System.Security.Cryptography;
using GameZone.Data;
using GameZone.DTOs;
using GameZone.Models;
using GameZone.Services;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace GameZone.Api.Tests;

public sealed class ClubServiceTests : IAsyncLifetime
{
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly SqliteConnection connection = new("Data Source=:memory:;Foreign Keys=True");
    private readonly TestClock clock = new(new DateTimeOffset(2026, 11, 6, 12, 0, 0, TimeSpan.Zero));
    private ClubDb db = null!;
    private ClubService club = null!;
    private IdentityService identity = null!;
    private Guid user;

    public async Task InitializeAsync()
    {
        await connection.OpenAsync(Ct);
        db = new ClubDb(new DbContextOptionsBuilder<ClubDb>().UseSqlite(connection).Options);
        await ClubSeed.InitializeAsync(db, development: false);
        club = new ClubService(db, clock);
        var jwt = new JwtSettings("tests", "gamezone", new SymmetricSecurityKey(RandomNumberGenerator.GetBytes(32)));
        identity = new IdentityService(db, jwt, clock);

        var player = new User
        {
            Username = "player", Nickname = "Игрок", PasswordHash = Passwords.Hash("Player!2026"),
            CreatedAt = clock.GetUtcNow().UtcDateTime
        };
        db.Users.Add(player);
        await db.SaveChangesAsync(Ct);
        user = player.Id;
    }

    public async Task DisposeAsync()
    {
        await db.DisposeAsync();
        await connection.DisposeAsync();
    }

    [Theory]
    [InlineData("2026-11-06", "20:00", "three", 1600, 3)]
    [InlineData("2026-11-07", "00:00", "three", 2000, 3)]
    [InlineData("2026-11-07", "09:00", "night", 4500, 10)]
    public async Task CheckoutUsesClubTimeAndTariff(string date, string time, string tariff, long price, int hours)
    {
        await Deposit(20_000);
        var bookings = await club.Checkout(user, new([1, 2], date, time, tariff), Ct);

        Assert.Equal(2, bookings.Count);
        Assert.All(bookings, booking =>
        {
            Assert.Equal(price, booking.Cost);
            Assert.Equal(bookings[0].GroupId, booking.GroupId);
            Assert.Equal(TimeSpan.FromHours(hours), booking.EndsAt - booking.StartsAt);
        });
        if (tariff == "night")
            Assert.Equal(new DateTime(2026, 11, 8, 3, 0, 0, DateTimeKind.Utc), bookings[0].EndsAt);
        var profile = await identity.Me(user, Ct);
        Assert.Equal(20_000 - price * 2, profile.Balance);
        Assert.Equal(3, profile.Level!.Number);
        Assert.Equal(20_000, profile.Level.Amount);
        Assert.Equal(2, (await club.Transactions(user, Ct)).Count(tx => tx.Type == "payment"));
    }

    [Fact]
    public async Task InsufficientBalanceDoesNotCreateBookingsOrPayments()
    {
        await Deposit(1_000);

        var error = await Assert.ThrowsAsync<ApiError>(() => Book([1, 2], "20:00"));

        Assert.Equal(409, error.Status);
        Assert.Equal("Недостаточно средств на балансе.", error.Message);
        Assert.Empty(await club.Bookings(user, Ct));
        Assert.Equal("topup", Assert.Single(await club.Transactions(user, Ct)).Type);
        Assert.Equal(1_000, (await identity.Me(user, Ct)).Balance);
    }

    [Fact]
    public async Task OverlapRollsBackGroupAndAdjacentBookingIsAllowed()
    {
        await Deposit(5_000);
        await Book([1], "20:00");

        var error = await Assert.ThrowsAsync<ApiError>(() => Book([2, 1], "20:30"));

        Assert.Equal(409, error.Status);
        Assert.Contains("PC01", error.Message);
        Assert.Single(await club.Bookings(user, Ct));
        Assert.Empty((await club.Computer(2, Ct)).OccupiedIntervals);
        Assert.Equal(4_200, (await identity.Me(user, Ct)).Balance);
        var adjacent = Assert.Single(await Book([1], "21:00"));
        Assert.Equal("reserved", adjacent.Status);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task CancelReturnsFundsToBookingOwnerExactlyOnce(bool cancelAsAdmin)
    {
        await Deposit(5_000);
        var booking = Assert.Single(await Book([1], "20:00"));
        Guid? owner = cancelAsAdmin ? null : user;

        Assert.Equal(404, (await Assert.ThrowsAsync<ApiError>(() => club.Cancel(Guid.NewGuid(), booking.Id, Ct))).Status);
        var cancelled = await club.Cancel(owner, booking.Id, Ct);
        var duplicate = await Assert.ThrowsAsync<ApiError>(() => club.Cancel(owner, booking.Id, Ct));

        Assert.Equal("cancelled", cancelled.Status);
        Assert.Equal(409, duplicate.Status);
        Assert.Equal("Available", (await club.Computer(1, Ct)).Status);
        Assert.Equal(5_000, (await identity.Me(user, Ct)).Balance);
        var refund = Assert.Single(await club.Transactions(user, Ct), tx => tx.Type == "refund");
        Assert.Equal(booking.Id, refund.BookingId);
        Assert.Equal(booking.Cost, refund.Amount);
        Assert.Equal(0, (await club.Statistics(Ct)).Revenue);
    }

    [Fact]
    public async Task ComputerStatusFollowsBookingTimesAndBlocking()
    {
        await Deposit(5_000);
        await Book([1], "20:00");
        await Book([1], "23:00");

        Assert.Equal("Reserved", (await club.Computer(1, Ct)).Status);
        clock.Advance(TimeSpan.FromHours(3));
        var busy = (await club.Computers(null, Ct)).First();
        Assert.Equal("Occupied", busy.Status);
        Assert.Equal(new DateTime(2026, 11, 6, 16, 0, 0, DateTimeKind.Utc), busy.BusyUntil);
        var blocked = await club.Block(1, new(true), Ct);
        Assert.Equal("Blocked", blocked.Status);
        Assert.True(blocked.HasBookingConflict);
        clock.Advance(TimeSpan.FromHours(1));
        Assert.Equal("Reserved", (await club.Block(1, new(false), Ct)).Status);
        clock.Advance(TimeSpan.FromHours(3));
        Assert.Equal("Available", (await club.Computer(1, Ct)).Status);
    }

    [Fact]
    public async Task ExtendRejectsConflictAndCompleteReleasesCurrentSession()
    {
        await Deposit(5_000);
        var booking = Assert.Single(await Book([1], "20:00"));
        await Book([1], "22:00");
        clock.Advance(TimeSpan.FromHours(3.5));

        Assert.Equal(409, (await Assert.ThrowsAsync<ApiError>(() => club.Extend(booking.Id, 2, Ct))).Status);
        var extended = await club.Extend(booking.Id, 1, Ct);
        Assert.Equal(booking.EndsAt.AddHours(1), extended.EndsAt);
        Assert.Equal(1_600, extended.Cost);
        Assert.Equal(2_600, (await identity.Me(user, Ct)).Balance);
        Assert.Equal("completed", (await club.Complete(booking.Id, Ct)).Status);
        Assert.Equal("Reserved", (await club.Computer(1, Ct)).Status);
    }

    [Fact]
    public async Task TariffUpdateAndRepeatedDepositAreReflectedInCheckout()
    {
        var payment = Guid.NewGuid();
        await club.Topup(user, new(5_000, payment), Ct);
        Assert.Equal(5_000, (await club.Topup(user, new(5_000, payment), Ct)).Balance);
        Assert.Equal(409, (await Assert.ThrowsAsync<ApiError>(() => club.Topup(user, new(6_000, payment), Ct))).Status);
        Assert.Equal(400, (await Assert.ThrowsAsync<ApiError>(() => club.UpdateTariff("hour", new(0, 1_100), Ct))).Status);
        await club.UpdateTariff("hour", new(900, 1_100), Ct);
        Assert.Equal(900, (await club.Tariffs(Ct)).Single(tariff => tariff.Id == "hour").WeekdayPrice);
        var booking = Assert.Single(await Book([1], "20:00"));
        Assert.Equal(900, booking.Cost);
        Assert.Equal(4_100, (await identity.Me(user, Ct)).Balance);
        Assert.Equal(900, (await club.Statistics(Ct)).Revenue);
        Assert.Equal("Игрок", Assert.Single(await club.Bookings(null, Ct)).CustomerNickname);
        Assert.Null(Assert.Single(await club.Bookings(user, Ct)).CustomerNickname);
    }

    [Fact]
    public async Task RegistrationLoginAndPasswordChangeUseStoredHash()
    {
        var registered = await identity.Register(new("NewPlayer", "Новый игрок", "Initial!2026"), Ct);
        Assert.Equal("newplayer", registered.User.Login);
        Assert.Equal(1, registered.User.Level!.Number);
        Assert.False(string.IsNullOrWhiteSpace(registered.Token));
        Assert.Equal(409, (await Assert.ThrowsAsync<ApiError>(() =>
            identity.Register(new("NEWPLAYER", "Дубль", "Another!2026"), Ct))).Status);
        Assert.Equal(401, (await Assert.ThrowsAsync<ApiError>(() => identity.Login(new("newplayer", "Wrong!2026"), Ct))).Status);

        var updated = await identity.Update(registered.User.Id, new("Игрок 2", "+77001234567", "nova"), Ct);
        Assert.Equal("+7 (700)123-45-67", updated.Phone);
        Assert.Equal("nova", updated.Avatar);
        Assert.Equal(400, (await Assert.ThrowsAsync<ApiError>(() =>
            identity.ChangePassword(registered.User.Id, new("Wrong!2026", "Updated!2026"), Ct))).Status);
        await identity.ChangePassword(registered.User.Id, new("Initial!2026", "Updated!2026"), Ct);
        Assert.Equal(401, (await Assert.ThrowsAsync<ApiError>(() => identity.Login(new("newplayer", "Initial!2026"), Ct))).Status);
        Assert.Equal(registered.User.Id, (await identity.Login(new("NEWPLAYER", "Updated!2026"), Ct)).User.Id);
    }

    private Task<UserDto> Deposit(long amount) => club.Topup(user, new(amount, Guid.NewGuid()), Ct);

    private Task<IReadOnlyList<BookingDto>> Book(int[] computers, string time) =>
        club.Checkout(user, new(computers, "2026-11-06", time, "hour"), Ct);

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(TimeSpan duration) => now += duration;
    }
}
