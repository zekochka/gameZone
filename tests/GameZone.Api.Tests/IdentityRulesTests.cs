using System.Security.Cryptography;
using GameZone.Models;
using GameZone.Services;
using Xunit;

namespace GameZone.Api.Tests;

public sealed class IdentityRulesTests
{
    [Fact]
    public void HashUsesUniqueSaltAndPbkdf2Sha256()
    {
        const string password = "GameZone!2026";
        var hash = Passwords.Hash(password);
        var second = Passwords.Hash(password);
        var parts = hash.Split('.');
        var salt = Convert.FromBase64String(parts[1]);
        var iterations = int.Parse(parts[0]);

        Assert.NotEqual(parts[1], second.Split('.')[1]);
        Assert.True(iterations >= 600_000);
        Assert.True(salt.Length >= 16);
        Assert.Equal(Convert.FromBase64String(parts[2]),
            Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, 32));
        Assert.True(Passwords.Verify(password, hash));
        Assert.False(Passwords.Verify("Wrong!2026", hash));
        Assert.False(Passwords.Verify(password, "600000.not-base64.hash"));
        Assert.False(Passwords.Verify(password, "invalid"));
    }

    [Theory]
    [InlineData(0L, 1, "Новичок", 5_000L)]
    [InlineData(4_999L, 1, "Новичок", 5_000L)]
    [InlineData(5_000L, 2, "Игрок", 15_000L)]
    [InlineData(15_000L, 3, "Постоянный игрок", 30_000L)]
    [InlineData(30_000L, 4, "Pro", 60_000L)]
    [InlineData(60_000L, 5, "Legend", null)]
    public void UserLevelUsesTotalDepositedEvenWhenBalanceIsZero(long total, int number, string name, long? next)
    {
        var user = new User { Username = "player", Nickname = "Игрок", PasswordHash = "unused", TotalDeposited = total };
        var level = IdentityService.Profile(user).Level!;

        Assert.Equal((number, name, total, next), (level.Number, level.Name, level.Amount, level.Next));
        Assert.InRange(level.Percent, 0, 100);
        if (next is null) Assert.Equal(100m, level.Percent);
    }
}
