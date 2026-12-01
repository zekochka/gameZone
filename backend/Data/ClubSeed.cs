using GameZone.Models;
using GameZone.Services;
using Microsoft.EntityFrameworkCore;

namespace GameZone.Data;

public static class ClubSeed
{
    public static async Task InitializeAsync(ClubDb db, bool development)
    {
        await db.Database.EnsureCreatedAsync();
        await db.WriteAsync(async () =>
        {
            // EnsureCreated does not add tables to an existing SQLite database.
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS ChatMessages (
                    Id TEXT NOT NULL PRIMARY KEY,
                    UserId TEXT NOT NULL REFERENCES Users(Id) ON DELETE RESTRICT,
                    Content TEXT NOT NULL,
                    Role TEXT NOT NULL CONSTRAINT CK_ChatMessages_Role CHECK (Role IN ('User', 'Assistant', 'Admin')),
                    CreatedAt TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS IX_ChatMessages_UserId_CreatedAt ON ChatMessages (UserId, CreatedAt);

                CREATE TABLE IF NOT EXISTS SupportRequests (
                    Id TEXT NOT NULL PRIMARY KEY,
                    UserId TEXT NOT NULL REFERENCES Users(Id) ON DELETE RESTRICT,
                    MessageId TEXT NOT NULL REFERENCES ChatMessages(Id) ON DELETE RESTRICT,
                    Category TEXT NOT NULL CONSTRAINT CK_SupportRequests_Category CHECK (Category IN ('booking', 'technical', 'payment', 'unknown')),
                    Status TEXT NOT NULL CONSTRAINT CK_SupportRequests_Status CHECK (Status IN ('New', 'Processed')),
                    CreatedAt TEXT NOT NULL,
                    ProcessedAt TEXT NULL,
                    ProcessedBy TEXT NULL REFERENCES Users(Id) ON DELETE RESTRICT,
                    AdminReply TEXT NULL
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_SupportRequests_MessageId ON SupportRequests (MessageId);
                CREATE INDEX IF NOT EXISTS IX_SupportRequests_UserId ON SupportRequests (UserId);
                CREATE INDEX IF NOT EXISTS IX_SupportRequests_ProcessedBy ON SupportRequests (ProcessedBy);
                CREATE INDEX IF NOT EXISTS IX_SupportRequests_Status_Category_CreatedAt ON SupportRequests (Status, Category, CreatedAt);
                """);

            if (development && !await db.Users.AnyAsync(user => user.Username == "admin"))
            {
                db.Users.Add(new User
                {
                    Username = "admin", Nickname = "admin", Role = Roles.Admin,
                    Avatar = "nova", PasswordHash = Passwords.Hash("Test123!"), CreatedAt = DateTime.UtcNow
                });
            }

            var computerIds = await db.Computers.Select(x => x.Id).ToListAsync();
            for (var i = 0; i < 30; i++)
            {
                if (!computerIds.Contains(i + 1))
                    db.Computers.Add(new Computer { Id = i + 1, Number = $"PC{i + 1:00}", PositionX = i / 5, PositionY = i % 5 });
            }

            Tariff[] tariffs =
            [
                new() { Id = "hour", Name = "1 час", DurationMinutes = 60, WeekdayPrice = 800, WeekendPrice = 1000 },
                new() { Id = "three", Name = "2+1 (3 часа)", DurationMinutes = 180, WeekdayPrice = 1600, WeekendPrice = 2000 },
                new() { Id = "five", Name = "3+2 (5 часов)", DurationMinutes = 300, WeekdayPrice = 2400, WeekendPrice = 3000 },
                new() { Id = "day", Name = "День · 08:00–18:00", DurationMinutes = 600, WeekdayPrice = 4000, WeekendPrice = 5000, StartHour = new(8, 0), EndHour = new(18, 0) },
                new() { Id = "night", Name = "Ночь · 22:00–08:00", DurationMinutes = 600, WeekdayPrice = 3500, WeekendPrice = 4500, StartHour = new(22, 0), EndHour = new(8, 0) }
            ];
            var tariffIds = await db.Tariffs.Select(x => x.Id).ToListAsync();
            db.Tariffs.AddRange(tariffs.Where(tariff => !tariffIds.Contains(tariff.Id)));
            return true;
        }, CancellationToken.None);
    }
}
