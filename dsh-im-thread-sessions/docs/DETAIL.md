# IM thread sessions

Routes IM thread messages (such as Feishu topics) to isolated hosted DSH sessions per thread.

## Usage

- Mention the bot in a thread and that thread gets its own hosted session; later messages in the same thread continue that session.
- Direct messages and normal group timeline messages are unaffected and keep using the bot's dispatcher session.
- Thread sessions inherit the agent preset, model, working directory, tool restrictions, and output renderer from the bot's `access.dispatch`.

## Notes

- Feishu group bots receive only messages that mention them by default, so every message in a thread needs an @mention.
- After changing a bot's `access.dispatch`, the next thread message resets that thread's session with the new settings.
- Uninstalling keeps already-created thread session records in storage.
