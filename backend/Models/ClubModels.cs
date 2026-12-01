namespace GameZone.Models;

public static class Roles
{
    public const string Admin = "Admin";
    public const string User = "User";
}

public enum BookingStatus { Reserved, Active, Completed, Cancelled }
public enum TransactionType { Deposit, Payment, Refund }

public sealed class User
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Username { get; set; }
    public required string Nickname { get; set; }
    public required string PasswordHash { get; set; }
    public string? Phone { get; set; }
    public string Avatar { get; set; } = "phantom";
    public string Role { get; set; } = Roles.User;
    public long Balance { get; set; }
    public long TotalDeposited { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class Computer
{
    public int Id { get; set; }
    public required string Number { get; set; }
    public string Processor { get; set; } = "Intel Core i5-13400F";
    public string GraphicsCard { get; set; } = "NVIDIA GeForce RTX 4060";
    public string Ram { get; set; } = "32 ГБ DDR4";
    public string Monitor { get; set; } = "24″ · 165 Гц";
    public bool IsBlocked { get; set; }
    public int PositionX { get; set; }
    public int PositionY { get; set; }
}

public sealed class Booking
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid GroupId { get; set; }
    public Guid UserId { get; set; }
    public int ComputerId { get; set; }
    public required string TariffId { get; set; }
    public Tariff Tariff { get; set; } = null!;
    public DateTime StartTime { get; set; }
    public DateTime EndTime { get; set; }
    public long TotalPrice { get; set; }
    public BookingStatus Status { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class Transaction
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public Guid? BookingId { get; set; }
    public Guid? PaymentKey { get; set; }
    public long Amount { get; set; }
    public TransactionType Type { get; set; }
    public required string Description { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class Tariff
{
    public required string Id { get; set; }
    public required string Name { get; set; }
    public int DurationMinutes { get; set; }
    public long WeekdayPrice { get; set; }
    public long WeekendPrice { get; set; }
    public TimeOnly? StartHour { get; set; }
    public TimeOnly? EndHour { get; set; }
}

public enum ChatRole { User, Assistant, Admin }
public enum SupportStatus { New, Processed }

public sealed class ChatMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Content { get; set; }
    public ChatRole Role { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class SupportRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public User User { get; set; } = null!;
    public Guid MessageId { get; set; }
    public ChatMessage Message { get; set; } = null!;
    public string Category { get; set; } = "unknown";
    public SupportStatus Status { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public Guid? ProcessedBy { get; set; }
    public string? AdminReply { get; set; }
}
