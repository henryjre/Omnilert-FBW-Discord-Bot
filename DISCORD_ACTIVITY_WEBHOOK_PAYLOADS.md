# Discord activity webhook payloads

This document lists every activity currently delivered to `DISCORD_ACTIVITY_WEBHOOK_URL` by the bot.

Delivery occurs only when `DISCORD_ACTIVITY_LOG_ENABLED=true` and the event belongs to the configured guild (`prodGuildId` in production; `testGuildId` otherwise). Bot-authored and webhook-authored messages are excluded where applicable. The HTTP body is the JSON envelope shown below, posted unchanged with the headers `X-Omnilert-Event-Id`, `X-Omnilert-Timestamp`, and `X-Omnilert-Signature`.

## Common envelope

Every payload has this shape. Values represented as `<...>` are runtime values; optional/unavailable values are `null`.

```json
{
  "id": "<event-specific id>",
  "schema_version": 1,
  "type": "<activity type>",
  "source": "discord",
  "occurred_at": "<ISO-8601 timestamp>",
  "observed_at": "<ISO-8601 timestamp>",
  "guild_id": "<Discord guild ID>",
  "actor": {
    "discord_user_id": "<ID>",
    "username": "<username>",
    "display_name": "<display name>"
  },
  "subject": {},
  "context": {
    "channel_id": "<ID>",
    "channel_name": "<name>",
    "channel_type": "text|voice|category|thread|forum|forum_post",
    "parent_channel_id": "<ID or null>",
    "parent_channel_name": "<name or null>"
  },
  "content": {},
  "log": {
    "event_type": "<same as type>",
    "actor": "<same object as actor>",
    "subject": "<same object as subject>",
    "location": {
      "channel_id": "<ID or null>",
      "channel_name": "<name or null>",
      "channel_type": "<type or null>",
      "parent_channel_id": "<ID or null>",
      "parent_channel_name": "<name or null>",
      "message_url": "<URL or null>"
    },
    "details": "<same object as content>"
  }
}
```

`context` also may include `message_url` and, for announcement acknowledgments, `thread_id`. The `log` object duplicates the event’s useful fields in a log-oriented format.

## Activity payloads

### Messages

| Activity | `type` | `subject` | `content` |
| --- | --- | --- | --- |
| Message created | `discord.message.created` | `{ "message_id", "author" }` | `{ "message": <message snapshot> }` |
| Message edited | `discord.message.edited` | `{ "message_id", "author" }` | `{ "before": <message snapshot or null>, "after": <message snapshot>, "before_available": <boolean> }` |
| Message deleted (including each message in a bulk delete) | `discord.message.deleted` | `{ "message_id", "author" }` | `{ "before": <message snapshot or null>, "content_available": <boolean> }` |

A message snapshot has this exact field set:

```json
{
  "message_id": "<ID>",
  "guild_id": "<ID>",
  "channel_id": "<ID>",
  "author_id": "<ID or null>",
  "author": { "discord_user_id": "<ID>", "username": "<name>", "display_name": "<name>" },
  "content": "<message text or null>",
  "reference": { "message_id": "<ID or null>", "channel_id": "<ID or null>", "guild_id": "<ID or null>" },
  "attachments": [{ "id": "<ID>", "filename": "<name>", "content_type": "<MIME type>", "size": 123, "url": "<URL>" }],
  "created_at": "<ISO-8601 timestamp>",
  "edited_at": "<ISO-8601 timestamp or null>",
  "observed_at": "<ISO-8601 timestamp>",
  "context": "<the channel context, including message_url>"
}
```

### Reactions

| Activity | `type` | `actor` | `subject` | `content` |
| --- | --- | --- | --- | --- |
| Reaction added | `discord.reaction.added` | Reacting user | Message `{ "message_id", "author" }` | `{ "emoji": <emoji>, "message_content": "<reacted message text or null>", "author": "<message author's server nickname or null>" }` |
| Reaction removed | `discord.reaction.removed` | Reacting user | Message `{ "message_id", "author" }` | `{ "emoji": <emoji>, "message_content": "<reacted message text or null>", "author": "<message author's server nickname or null>" }` |
| A single reaction emoji cleared | `discord.reaction.cleared` | All-null identity (Discord does not supply an actor here) | Message `{ "message_id", "author" }` | `{ "emoji": <emoji>, "message_content": "<reacted message text or null>", "author": "<message author's server nickname or null>" }` |
| All reactions cleared from a message | `discord.reaction.cleared` | All-null identity | Message `{ "message_id", "author" }` | `{ "reaction_count": <number or null>, "message_content": "<reacted message text or null>", "author": "<message author's server nickname or null>" }` |

The emoji object is `{ "id": "<custom emoji ID or null>", "name": "<name or unicode emoji>", "animated": <boolean> }`. In reaction payloads, `author` is the reacted message author's current server display name (`GuildMember.displayName`), which reflects their server nickname; it is `null` when Discord did not provide the member. The two clear operations intentionally share the same event type, so distinguish them from the `content` keys.

### Voice

| Activity | `type` | `actor` / `subject` | `content` |
| --- | --- | --- | --- |
| Joined voice | `discord.voice.joined` | The member who joined | `{ "from_channel_id": null, "to_channel_id": "<ID>", "from_channel": <voice channel context>, "to_channel": <voice channel context> }` |
| Left voice | `discord.voice.left` | The member who left | `{ "from_channel_id": "<ID>", "to_channel_id": null, "from_channel": <voice channel context>, "to_channel": <voice channel context> }` |
| Moved between voice channels | `discord.voice.moved` | The member who moved | `{ "from_channel_id": "<ID>", "to_channel_id": "<ID>", "from_channel": <voice channel context>, "to_channel": <voice channel context> }` |

`subject` is the same Discord user identity as `actor`. The outer `context` identifies the destination channel for joins/moves and the prior channel for leaves.

### Audit-log activities

These are emitted from Discord audit-log entries. `actor` is the audit-log executor. For channel events, `subject` is `{ "channel_id": "<ID>" }`; for member events it is the affected user identity.

| Activity | `type` | `content` |
| --- | --- | --- |
| Channel created (also thread created) | `discord.channel.created` | `{ "reason": "<audit reason or null>", "name": "<channel/thread name or null>", "audit_log_entry_id": "<ID>" }` |
| Channel deleted (also thread deleted) | `discord.channel.deleted` | Same fields as channel created |
| Member kicked | `discord.member.kicked` | Same fields; `name` is normally `null` |
| Member banned | `discord.member.banned` | Same fields; `name` is normally `null` |

### Commands and announcement acknowledgments

| Activity | `type` | `subject` | `content` |
| --- | --- | --- |
| Slash command invoked and completed | `discord.slash_command.invoked` | `{ "interaction_id": "<ID>" }` | `{ "command": "<command name>", "subcommand_group": "<name or null>", "subcommand": "<name or null>", "options": <normalized options>, "outcome": "succeeded|failed|cooldown_rejected", "failure_code": "<safe error code or null>", "duration_ms": <number or null> }` |
| Announcement acknowledged | `discord.announcement.acknowledged` | `{ "announcement_id": "<message ID>" }` | `{ "announcement_id": "<message ID>", "announcement_title": "<embed title or first content line or null>", "announcement_message_url": "<URL>", "acknowledged_at": "<ISO-8601 timestamp>" }` |

For slash commands, options are recursive objects in the form `{ "name", "type", "value" }`. User and mentionable-user option values are Discord user identities; channel values are channel contexts; role values are `{ "discord_role_id", "name" }`; attachment values use the attachment shape above. Primitive option values are sent unchanged.

The command activity is created as `capturing`, then finalized and delivered after command execution. Its final `outcome`, `failure_code`, and `duration_ms` therefore reflect the completed result, not merely invocation.

## Source locations

- Envelope construction and all activity builders: `src/utils/discordActivity.js`
- HTTP delivery: `src/queue/discordActivityQueue.js`
- Discord event wiring: `src/events/client/`
- Announcement acknowledgment wiring: `src/components/button/announcementButtons/announcementAcknowledge.js`
