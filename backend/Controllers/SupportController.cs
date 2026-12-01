using GameZone.DTOs;
using GameZone.Models;
using GameZone.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GameZone.Controllers;

[ApiController, Authorize(Roles = Roles.User), Route("api/chat")]
public sealed class ChatController(SupportService support, OllamaService ollama) : ControllerBase
{
    private Guid UserId => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet("history")]
    public Task<IReadOnlyList<ChatMessageDto>> History(CancellationToken ct) => support.History(UserId, ct);

    [HttpGet("status")]
    public async Task<ChatStatusDto> Status(CancellationToken ct) => new(await ollama.IsAvailable(ct));

    [HttpPost("message")]
    public async Task<ActionResult<ChatExchangeDto>> Send(ChatInput input, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(input.Content) || input.Content.Length > 2000)
            return BadRequest(new { error = "Введите сообщение длиной от 1 до 2000 символов." });
        return StatusCode(201, await support.Send(UserId, input.Content.Trim(), ct));
    }
}

[ApiController, Authorize(Roles = Roles.Admin), Route("api/support/requests")]
public sealed class SupportController(SupportService support) : ControllerBase
{
    [HttpGet]
    public Task<SupportListDto> List(string? status, string? category, CancellationToken ct) => support.List(status, category, ct);

    [HttpGet("{id}")]
    public Task<SupportDetailDto> Detail(Guid id, CancellationToken ct) => support.Detail(id, ct);

    [HttpPatch("{id}/category")]
    public Task<SupportDetailDto> Category(Guid id, CategoryInput input, CancellationToken ct) =>
        support.ChangeCategory(id, input.Category, ct);

    [HttpPatch("{id}/process")]
    public async Task<ActionResult<SupportDetailDto>> Process(Guid id, ProcessSupportInput input, CancellationToken ct)
    {
        if (input.AdminReply?.Length > 2000)
            return BadRequest(new { error = "Ответ должен содержать не более 2000 символов." });
        var adminId = Guid.Parse(User.FindFirst("sub")!.Value);
        var reply = string.IsNullOrWhiteSpace(input.AdminReply) ? null : input.AdminReply.Trim();
        return Ok(await support.Process(id, adminId, input.Category, reply, ct));
    }
}
