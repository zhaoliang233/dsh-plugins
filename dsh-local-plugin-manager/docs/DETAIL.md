# Local plugin manager

Shows local source plugins linked into the current web profile on the Plugins page and lets you quickly enable, disable, or remove them.

## Usage

- Open **Plugins → Installed** and choose a plugin mounted through `link:`.
- Its detail page shows a **Local source** badge and a **Local source** section with the source path, loader rows (when the row id differs from the package name or there are several), description, and state.
- The switch enables or disables the plugin; the trash button asks for confirmation before removing it from the profile (source directories and plugin data are kept).

## Notes

- Only plugins mounted through `link:` in the current web profile are listed; registry plugins stay under the official Plugins page.
- General installation, updates, and the full plugin list live in the official Plugins page; both sides edit the same profile overrides.
- The manager protects itself from being disabled or removed here, and shows complex bundles (those rewriting existing rows) as not manageable.
