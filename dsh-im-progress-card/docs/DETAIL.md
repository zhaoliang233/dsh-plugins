# IM progress card

Registers the `progress-card` output renderer for IM-hosted sessions: one in-place streaming card shows the current action, recent tool calls, and elapsed time in Feishu or other IM chats.

## Usage

- Set a bot's `access.dispatch.output` to `progress-card`; later messages for that bot then get the progress card.
- One card is created per turn and updated in place; it settles on **completed**, **stopped**, or **failed** at the end of the turn.
- Adjust the renderer id, recent tool count, and refresh intervals from **Settings → IM progress card** (or **Plugins → Installed → IM progress card → Included components → Configure**); saves apply immediately.

## Notes

- The final answer still goes through `im_reply` / `im_send`; the card only reports progress.
- Refresh intervals have floors: `throttleMs` ≥ 300ms and `tickMs` ≥ 1000ms.
