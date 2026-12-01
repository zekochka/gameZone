using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using GameZone.Data;
using GameZone.DTOs;
using GameZone.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace GameZone.Services;

public sealed class ApiError(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
    public static ApiError Invalid(string message) => new(400, message);
    public static ApiError Missing(string message) => new(404, message);
    public static ApiError Conflict(string message) => new(409, message);
}

public sealed record JwtSettings(string Issuer, string Audience, SymmetricSecurityKey Key);

public static partial class Passwords
{
    private const int Iterations = 600_000;
    private const int HashLength = 32;

    public static bool Valid(string password) => password.Length <= 128 && PasswordPattern().IsMatch(password);

    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, HashAlgorithmName.SHA256, HashLength);
        return string.Join('.', Iterations.ToString(CultureInfo.InvariantCulture),
            Convert.ToBase64String(salt), Convert.ToBase64String(hash));
    }

    public static bool Verify(string password, string encoded)
    {
        if (password.Length > 128) return false;
        var parts = encoded.Split('.');
        if (parts.Length != 3 || !int.TryParse(parts[0], out var iterations) || iterations is < Iterations or > 2_000_000)
            return false;
        try
        {
            var salt = Convert.FromBase64String(parts[1]);
            var expected = Convert.FromBase64String(parts[2]);
            var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, HashLength);
            return CryptographicOperations.FixedTimeEquals(expected, hash);
        }
        catch (FormatException) { return false; }
    }

    [GeneratedRegex(@"\A(?=.*\p{Lu})(?=.*[0-9])(?=.*[^\p{L}\p{N}\s]).{8,128}\z")]
    private static partial Regex PasswordPattern();
}

public sealed partial class IdentityService(ClubDb db, JwtSettings jwt, TimeProvider clock)
{
    private static readonly (long Minimum, string Name)[] Levels =
    [
        (0, "Новичок"), (5_000, "Игрок"), (15_000, "Постоянный игрок"), (30_000, "Pro"), (60_000, "Legend")
    ];
    private const string PasswordHelp = "Пароль должен содержать от 8 до 128 символов, заглавную букву, цифру и спецсимвол.";
    private static readonly string MissingUserHash = Passwords.Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)));

    public async Task<AuthDto> Register(RegisterRequest request, CancellationToken ct)
    {
        var login = NormalizeLogin(request.Login);
        var nickname = ReadNickname(request.Nickname);
        if (login.Length is < 1 or > 32 || login.Any(char.IsWhiteSpace))
            throw ApiError.Invalid("Введите логин до 32 символов без пробелов.");
        if (!Passwords.Valid(request.Password)) throw ApiError.Invalid(PasswordHelp);
        if (login == "admin" || await db.Users.AnyAsync(x => x.Username == login, ct))
            throw ApiError.Conflict("Этот логин уже занят.");

        var user = new User { Username = login, Nickname = nickname, PasswordHash = Passwords.Hash(request.Password), CreatedAt = clock.GetUtcNow().UtcDateTime };
        await db.WriteAsync(async () =>
        {
            if (await db.Users.AnyAsync(x => x.Username == login, ct)) throw ApiError.Conflict("Этот логин уже занят.");
            db.Users.Add(user);
            return true;
        }, ct);
        return Session(user);
    }

    public async Task<AuthDto> Login(LoginRequest request, CancellationToken ct)
    {
        var login = NormalizeLogin(request.Login);
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Username == login, ct);
        if (!Passwords.Verify(request.Password, user?.PasswordHash ?? MissingUserHash) || user is null)
            throw new ApiError(401, "Неверный логин или пароль.");
        return Session(user);
    }

    public async Task<UserDto> Me(Guid id, CancellationToken ct) => Profile(await FindUser(id, ct));

    public async Task<UserDto> Update(Guid id, ProfileRequest request, CancellationToken ct)
    {
        var nickname = ReadNickname(request.Nickname);
        var phone = request.Phone?.Trim();
        if (!string.IsNullOrEmpty(phone) && !PhonePattern().IsMatch(phone))
            throw ApiError.Invalid("Введите номер в формате +7 и десять цифр.");
        if (request.Avatar is not ("phantom" or "nova" or "volt")) throw ApiError.Invalid("Выберите аватар из списка.");

        return await db.WriteAsync(async () =>
        {
            var user = await FindUser(id, ct);
            user.Nickname = nickname;
            user.Phone = string.IsNullOrEmpty(phone) ? null : FormatPhone(phone);
            user.Avatar = request.Avatar;
            return Profile(user);
        }, ct);
    }

    public async Task ChangePassword(Guid id, PasswordRequest request, CancellationToken ct)
    {
        if (!Passwords.Valid(request.NewPassword)) throw ApiError.Invalid(PasswordHelp);
        var previous = (await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct))?.PasswordHash
            ?? throw ApiError.Missing("Пользователь не найден.");
        if (!Passwords.Verify(request.CurrentPassword, previous)) throw ApiError.Invalid("Текущий пароль указан неверно.");
        var next = Passwords.Hash(request.NewPassword);
        await db.WriteAsync(async () =>
        {
            var user = await FindUser(id, ct);
            if (user.PasswordHash != previous) throw ApiError.Conflict("Пароль уже изменён. Повторите запрос.");
            user.PasswordHash = next;
            return true;
        }, ct);
    }

    public static UserDto Profile(User user) => new(user.Id, user.Username, user.Nickname, user.Role,
        user.Avatar, user.Phone ?? "", user.Balance, user.TotalDeposited,
        user.Role == Roles.User ? CalculateLevel(user.TotalDeposited) : null);

    private static UserLevelDto CalculateLevel(long amount)
    {
        var index = Array.FindLastIndex(Levels, level => amount >= level.Minimum);
        long? next = index + 1 < Levels.Length ? Levels[index + 1].Minimum : null;
        var percent = next is { } target ? (decimal)amount / target * 100 : 100;
        return new(index + 1, Levels[index].Name, amount, next, percent);
    }

    internal static string DescribeLevels() => string.Join(", ", Levels.Select(level => $"{level.Name} — от {level.Minimum} ₸"));

    private async Task<User> FindUser(Guid id, CancellationToken ct) =>
        await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw ApiError.Missing("Пользователь не найден.");

    private AuthDto Session(User user)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var claims = new[] { new Claim("sub", user.Id.ToString()), new Claim("role", user.Role) };
        var token = new JwtSecurityToken(jwt.Issuer, jwt.Audience, claims, now, now.AddDays(7),
            new SigningCredentials(jwt.Key, SecurityAlgorithms.HmacSha256));
        return new(new JwtSecurityTokenHandler().WriteToken(token), Profile(user));
    }

    private static string NormalizeLogin(string login) => login.Trim().ToLowerInvariant();
    private static string ReadNickname(string value)
    {
        var nickname = value.Trim();
        return nickname.Length is > 0 and <= 32 ? nickname : throw ApiError.Invalid("Введите никнейм до 32 символов.");
    }

    private static string FormatPhone(string phone)
    {
        var digits = new string(phone.Where(char.IsAsciiDigit).ToArray());
        return $"+7 ({digits[1..4]}){digits[4..7]}-{digits[7..9]}-{digits[9..11]}";
    }

    [GeneratedRegex(@"\A\+7(?:[0-9]{10}| ?\([0-9]{3}\) ?[0-9]{3}-[0-9]{2}-[0-9]{2})\z")]
    private static partial Regex PhonePattern();
}
