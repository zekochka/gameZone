namespace GameZone.DTOs;

public sealed record RegisterRequest(string Login, string Nickname, string Password);
public sealed record LoginRequest(string Login, string Password);
public sealed record ProfileRequest(string Nickname, string? Phone, string Avatar);
public sealed record PasswordRequest(string CurrentPassword, string NewPassword);
public sealed record CheckoutRequest(int[] ComputerIds, string Date, string Time, string TariffId);
public sealed record ExtendRequest(int Hours);
public sealed record BlockRequest(bool? Blocked);
public sealed record TopupRequest(long Amount, Guid RequestId);
public sealed record TariffRequest(long WeekdayPrice, long WeekendPrice);

public sealed record UserDto(Guid Id, string Login, string Nickname, string Role, string Avatar, string Phone,
    long Balance, long TotalTopups, UserLevelDto? Level);
public sealed record UserLevelDto(int Number, string Name, long Amount, long? Next, decimal Percent);
public sealed record AuthDto(string Token, UserDto User);
public sealed record IntervalDto(DateTime StartsAt, DateTime EndsAt);
public sealed record ComputerDto(int Id, string Name, string Cpu, string Gpu, string Ram, string Monitor, bool Blocked,
    int PositionX, int PositionY, string Status, DateTime? BusyUntil, IReadOnlyList<IntervalDto> OccupiedIntervals,
    bool HasBookingConflict);
public sealed record BookingDto(Guid Id, Guid GroupId, int ComputerId, Guid UserId, string TariffId, string TariffName,
    long Cost, string Status, DateTime StartsAt, DateTime EndsAt, string? CustomerNickname = null);
public sealed record TransactionDto(Guid Id, Guid UserId, Guid? BookingId, string Type, long Amount, DateTime CreatedAt,
    string Description);
public sealed record TariffDto(string Id, string Name, decimal Hours, string? FixedStart, long WeekdayPrice, long WeekendPrice);
public sealed record StatisticsDto(int Total, int Free, int Busy, int Blocked, int UserCount, int ActiveBookings, long Revenue);

public sealed record ChatInput(string Content);
public sealed record CategoryInput(string Category);
public sealed record ProcessSupportInput(string? AdminReply, string? Category);
public sealed record ChatMessageDto(Guid Id, string Content, string Role, DateTime CreatedAt);
public sealed record ChatStatusDto(bool Available);
public sealed record ChatExchangeDto(ChatMessageDto Message, ChatMessageDto Reply, bool Available);
public sealed record SupportItemDto(Guid Id, Guid UserId, string Nickname, string Content, string Category,
    string Status, DateTime CreatedAt);
public sealed record SupportDetailDto(SupportItemDto Request, string Login, string? AssistantReply,
    DateTime? ProcessedAt, Guid? ProcessedBy, string? AdminReply);
public sealed record SupportCountDto(string Status, string Category, int Count);
public sealed record SupportListDto(IReadOnlyList<SupportItemDto> Requests, IReadOnlyList<SupportCountDto> Counts);

