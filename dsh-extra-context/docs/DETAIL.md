# Extra context

Appends extra instructions and context to every conversation, subagent, and workflow sub-step in this DSH.

## Usage

- Open **Settings → Extra context** and use **Add context** to add entries. Each entry can be enabled, disabled, reordered, and previewed live with its estimated token cost.
- Changes apply immediately and are written to the plugin's profile configuration; they also survive conversation compaction.
- Turning off the master switch keeps every entry out of the prompt.
- The plugin page's **Settings** tab also has a summary entry that opens this panel.

## Notes

- Extra context is sent with every model request; keep it short to protect the context budget.
- It applies to subagents and workflow sub-steps as well as the current conversation.
