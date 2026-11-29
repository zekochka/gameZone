using GameZone.DTOs;
using GameZone.Models;
using GameZone.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GameZone.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public sealed class GameZoneController(IdentityService identity, ClubService club) : ControllerBase
{
    private Guid PlayerId => Guid.Parse(User.FindFirst("sub")!.Value);

    [AllowAnonymous, HttpPost("auth/register")]
    [ProducesResponseType<AuthDto>(201)]
    public async Task<ActionResult<AuthDto>> Register(RegisterRequest request, CancellationToken ct) =>
        StatusCode(201, await identity.Register(request, ct));

    [AllowAnonymous, HttpPost("auth/login")]
    public Task<AuthDto> Login(LoginRequest request, CancellationToken ct) => identity.Login(request, ct);

    [HttpGet("auth/me")]
    public Task<UserDto> Me(CancellationToken ct) => identity.Me(PlayerId, ct);

    [HttpGet("computers")]
    public Task<IReadOnlyList<ComputerDto>> Computers(CancellationToken ct) => club.Computers(null, ct);

    [HttpGet("computers/{id}")]
    public Task<ComputerDto> Computer(int id, CancellationToken ct) => club.Computer(id, ct);

    [Authorize(Roles = Roles.Admin), HttpPatch("computers/{id}/block")]
    public Task<ComputerDto> Block(int id, BlockRequest request, CancellationToken ct) => club.Block(id, request, ct);

    [Authorize(Roles = Roles.User), HttpGet("bookings/my")]
    public Task<IReadOnlyList<BookingDto>> MyBookings(CancellationToken ct) => club.Bookings(PlayerId, ct);

    [Authorize(Roles = Roles.Admin), HttpGet("bookings")]
    public Task<IReadOnlyList<BookingDto>> Bookings(CancellationToken ct) => club.Bookings(null, ct);

    [Authorize(Roles = Roles.User), HttpPost("bookings/checkout")]
    [ProducesResponseType<IReadOnlyList<BookingDto>>(201)]
    public async Task<ActionResult<IReadOnlyList<BookingDto>>> Checkout(CheckoutRequest request, CancellationToken ct) =>
        StatusCode(201, await club.Checkout(PlayerId, request, ct));

    [Authorize(Roles = Roles.User + "," + Roles.Admin), HttpPatch("bookings/{id}/cancel")]
    public Task<BookingDto> Cancel(Guid id, CancellationToken ct) =>
        club.Cancel(User.IsInRole(Roles.Admin) ? null : PlayerId, id, ct);

    [Authorize(Roles = Roles.Admin), HttpPatch("bookings/{id}/extend")]
    public Task<BookingDto> Extend(Guid id, ExtendRequest request, CancellationToken ct) => club.Extend(id, request.Hours, ct);

    [Authorize(Roles = Roles.Admin), HttpPatch("bookings/{id}/complete")]
    public Task<BookingDto> Complete(Guid id, CancellationToken ct) => club.Complete(id, ct);

    [Authorize(Roles = Roles.User), HttpPost("wallet/topup")]
    public Task<UserDto> Topup(TopupRequest request, CancellationToken ct) => club.Topup(PlayerId, request, ct);

    [Authorize(Roles = Roles.User), HttpGet("wallet/transactions")]
    public Task<IReadOnlyList<TransactionDto>> Transactions(CancellationToken ct) => club.Transactions(PlayerId, ct);

    [AllowAnonymous, HttpGet("tariffs")]
    public Task<IReadOnlyList<TariffDto>> Tariffs(CancellationToken ct) => club.Tariffs(ct);

    [Authorize(Roles = Roles.Admin), HttpPut("tariffs/{id}")]
    public Task<TariffDto> UpdateTariff(string id, TariffRequest request, CancellationToken ct) => club.UpdateTariff(id, request, ct);

    [HttpPut("users/me")]
    public Task<UserDto> UpdateProfile(ProfileRequest request, CancellationToken ct) => identity.Update(PlayerId, request, ct);

    [HttpPut("users/me/password")]
    public async Task<IActionResult> ChangePassword(PasswordRequest request, CancellationToken ct)
    {
        await identity.ChangePassword(PlayerId, request, ct);
        return Ok(new { message = "Пароль изменён." });
    }

    [Authorize(Roles = Roles.Admin), HttpGet("admin/users")]
    public Task<IReadOnlyList<UserDto>> Users(CancellationToken ct) => club.Users(ct);

    [Authorize(Roles = Roles.Admin), HttpGet("admin/statistics")]
    public Task<StatisticsDto> Statistics(CancellationToken ct) => club.Statistics(ct);
}
