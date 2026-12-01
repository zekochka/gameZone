using GameZone.Models;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace GameZone.Data;

public sealed class ClubDb(DbContextOptions<ClubDb> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Computer> Computers => Set<Computer>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<Tariff> Tariffs => Set<Tariff>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<SupportRequest> SupportRequests => Set<SupportRequest>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<User>(user =>
        {
            user.Property(x => x.Username).UseCollation("NOCASE").HasMaxLength(32);
            user.HasIndex(x => x.Username).IsUnique();
            user.ToTable(table =>
            {
                table.HasCheckConstraint("CK_Users_Balance", "Balance >= 0 AND TotalDeposited >= 0");
                table.HasCheckConstraint("CK_Users_Role", "Role IN ('Admin', 'User')");
            });
        });
        model.Entity<Computer>().HasIndex(x => x.Number).IsUnique();
        model.Entity<Booking>(booking =>
        {
            booking.HasIndex(x => new { x.ComputerId, x.StartTime, x.EndTime });
            booking.HasIndex(x => x.UserId);
            booking.Property(x => x.Status).HasConversion<string>();
            booking.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            booking.HasOne<Computer>().WithMany().HasForeignKey(x => x.ComputerId).OnDelete(DeleteBehavior.Restrict);
            booking.HasOne(x => x.Tariff).WithMany().HasForeignKey(x => x.TariffId).OnDelete(DeleteBehavior.Restrict);
            booking.ToTable(table => table.HasCheckConstraint("CK_Bookings_Interval", "StartTime < EndTime AND TotalPrice >= 0"));
        });
        model.Entity<Transaction>(transaction =>
        {
            transaction.HasIndex(x => new { x.UserId, x.CreatedAt });
            transaction.HasIndex(x => new { x.UserId, x.PaymentKey }).IsUnique();
            transaction.HasIndex(x => x.BookingId).IsUnique().HasFilter("\"Type\" = 'Refund'");
            transaction.Property(x => x.Type).HasConversion<string>();
            transaction.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            transaction.HasOne<Booking>().WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Restrict);
            transaction.ToTable(table => table.HasCheckConstraint("CK_Transactions_Amount",
                "(Type = 'Payment' AND Amount < 0) OR (Type IN ('Deposit', 'Refund') AND Amount > 0)"));
        });
        model.Entity<Tariff>().ToTable(table => table.HasCheckConstraint("CK_Tariffs_Prices",
            "WeekdayPrice > 0 AND WeekendPrice > 0 AND DurationMinutes > 0"));
        model.Entity<ChatMessage>(message =>
        {
            message.Property(x => x.Role).HasConversion<string>();
            message.HasIndex(x => new { x.UserId, x.CreatedAt });
            message.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            message.ToTable(table => table.HasCheckConstraint("CK_ChatMessages_Role", "Role IN ('User', 'Assistant', 'Admin')"));
        });
        model.Entity<SupportRequest>(request =>
        {
            request.Property(x => x.Status).HasConversion<string>();
            request.HasIndex(x => new { x.Status, x.Category, x.CreatedAt });
            request.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            request.HasOne(x => x.Message).WithOne().HasForeignKey<SupportRequest>(x => x.MessageId).OnDelete(DeleteBehavior.Restrict);
            request.HasOne<User>().WithMany().HasForeignKey(x => x.ProcessedBy).OnDelete(DeleteBehavior.Restrict);
            request.ToTable(table =>
            {
                table.HasCheckConstraint("CK_SupportRequests_Category", "Category IN ('booking', 'technical', 'payment', 'unknown')");
                table.HasCheckConstraint("CK_SupportRequests_Status", "Status IN ('New', 'Processed')");
            });
        });
    }

    public async Task<T> WriteAsync<T>(Func<Task<T>> write, CancellationToken ct)
    {
        await Database.OpenConnectionAsync(ct);
        try
        {
            var connection = (SqliteConnection)Database.GetDbConnection();
            // Acquire the write lock before reading availability or balances.
            await using var transaction = connection.BeginTransaction(deferred: false);
            await using var enlisted = await Database.UseTransactionAsync(transaction, ct);
            var result = await write();
            await SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return result;
        }
        finally { await Database.CloseConnectionAsync(); }
    }
}
