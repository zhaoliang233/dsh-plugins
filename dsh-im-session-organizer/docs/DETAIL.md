# IM session organizer

Files IM-hosted DSH sessions into the workspace with the same main directory and gives untitled IM sessions a fallback title from their first message.

## Usage

- A session is attached to the workspace whose main directory matches the session cwd; with several matching workspaces the first one in sidebar order wins.
- On the first IM text message of an untitled session, a fallback title is written (first 5 whitespace-separated words, at most 40 UTF-8 bytes) and the currently configured DSH title model is called once; later messages never rename the session automatically.
- Existing titles are never overwritten (including user renames and old session titles), and opening a session does not change its title. A failed title-model call keeps the fallback title.
- Existing IM sessions are attached at startup (backfilled once workspaceRegistry is ready); titles are not filled on open.
- Applies only to IM-hosted sessions (thread sessions and the bot's default dispatcher sessions), never to ordinary web sessions.
