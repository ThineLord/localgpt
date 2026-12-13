# Changelog

Released versions follow [the version policy](versioning.md). `VERSION.txt` is the application version; database schemas and historical Round numbers are separate identifiers.

## [Unreleased]

## [0.3.3] - 2026-12-13

### Changed

- Each pixel wallpaper has its own motion. Graphite crests rise in waves, light flows around the vortices in Starry Night, and Water Lilies moves with ripples and reflections in daylight or moonlight. Pausing holds the current frame. All three scenes recede behind conversations.

## [0.3.2] - 2026-12-13

### Fixed

- New chats follow the selected model immediately and use an available default when the previous preference disappears. Saved drafts flag unavailable models and keep unsent text. Regenerate checks the original model before clearing an existing answer.
- Streaming separates leading reasoning from answer text through cancellation and truncation, preserves literal examples and accepts an empty final delta. Reasoning alone now prompts a retry. Invalid Auto decisions fall back to chat.
- Standalone extension chats can run without the workspace memory module. SQLite backup and test connections close promptly.

## [0.3.1] - 2026-11-26

### Fixed

- Confirming an IME candidate leaves the project name editor open. Late project refreshes preserve the navigation and edit target the user selected.
- Unsent drafts survive conflicting edits and failed writes in the same tab. When another window deletes the open chat, the app shows a surviving chat or an empty composer and keeps a separate copy of unsent input.
- A reference image stays with the composer that selected it. A failed navigation can still finish the attachment in the original chat.
- Inline code preserves literal asterisks inside paragraphs, lists and headings, including when emphasis surrounds the code span.
- Word source previews and retrieval preserve tabs and soft line breaks. Re-uploading an identical DOCX repairs its derived text and index while preserving its source ID and original bytes.

### Security

- Update the PDF reader to pypdf 6.21.4 or later in the 6.x series. Use Pillow 13 on Python 3.11+ and restrict both avatar decoder passes to the declared PNG, JPEG or WebP format. Python 3.10 retains Pillow 12.3.0 for compatibility and lacks Pillow 13's upstream security fixes.

## [0.3.0] - 2026-11-19

- Appearance can leave the background plain or show a dynamic wallpaper drawn in the browser. It stays off until chosen. The first styles are a black-white-gray cube field, Starry Night, and Water Lilies. The choice is kept in this browser, follows the interface language, and can be paused or resumed in Appearance. A hidden tab or a system request for reduced motion also suspends animation.

- Regenerating an earlier turn uses only its preceding conversation history. The elapsed timer starts at the new attempt while the turn keeps its place in the transcript.

- Regenerating a reply replaces that turn's answer. The same prompt is not added as another turn.
- Turning global memory off asks for confirmation. Saved entries stay until they are deleted separately.
- The generation settings panel uses the 1280×800 viewport, so quality, prompt strength, and seed stay on screen.
- After Stop, the stopped turn stays in the transcript: the prompt and any partial reply remain visible, and Send stays usable.
- A finished reply replaces the longer in-progress text. Think-tag cleanup stays: the answer is the final text and the reasoning stays separate. Longer partial text is kept only while the arriving snapshot is still in progress.
- The memory delete confirmation shows its confirm label. Deletion still requires that confirmation.
- English mid-generation status says “Generating” instead of the untranslated “正在生成”. Chinese status text is unchanged.
- The create-project example reads as a placeholder, so Create stays off until a real name is typed. Sidebar New project and + open that same dialog.
- After a reply finishes or is stopped, the caret returns to the composer and Send is usable without clicking the field first.
- English copy: “1 model”, a composer placeholder with room for “say”, and an English trashed-images section.
- Simplify the repository landing page and navigation; keep earlier design records and superseded browser scripts in Git history.
- Add two reviewed screenshots captured from an isolated synthetic demo, with bilingual README captions.

## [0.2.1] - 2026-11-09

### Fixed

- Keep slow live UI startup pending instead of failing after 15 seconds. A child-held per-port lease prevents repeated or concurrent launchers from starting duplicate processes.
- Clear stop-request feedback when its generation reaches a terminal state; a late acknowledgement cannot restore the waiting notice or overwrite another status.

## [0.2.0] - 2026-11-09

### Fixed

- Recover recognized abandoned chat/routing generations using shared POSIX ownership. Preserve partial output and request identity; never replay model calls or clear unknown legacy owners.
- Generate clearly labeled synthetic PNGs through production preview/download routes. Production SVG rejection is unchanged.
- Restore focus to the Memory settings trigger when closing its nested dialog.
- Publish chat completion after asynchronous resource cleanup, avoiding a brief ownership conflict on the next send.
- Keep extension diagnostics functional across cached package reloads and respect ComfyUI's configured port.

### Added

- About and health expose build version/commit and the running process's startup identity. Local diagnostics independently probe application health, LM Studio and ComfyUI without starting inference.
- A pinned one-command synthetic acceptance runner, isolated fixtures, machine-readable results, per-case screenshots/video and an explicit historical-test coverage map.

### Performance

- Cache project source chunks and terms in SQLite; backfill existing sources lazily and retrieve off the event loop. Preserve project isolation, deletion/restore, budget semantics and cancellation.

### Upgrade

- Runtime release: upgrade both writers together on a local POSIX filesystem after quiescing work and taking a consistent backup. Additive ownership and derived index tables are not a license to mix old/new writers. See [English notes](releases/0.2.0.md) / [中文说明](releases/0.2.0.zh-CN.md).

## [0.1.0] - 2026-11-09

First versioned source baseline, based on the existing main application at `d4520a3`.

### Added

- Separate English and Chinese home pages, user guides and agent guides.
- Canonical version file, release notes, local release validation and pull request checklist.
- Codex coordination with native subagent review and merge.

### Changed

- Simplified repository landing page and added a concise project introduction.
- Grouped previous design, collaboration and acceptance records under `docs/history/`.
- Documented source, tooling, runtime data and release ownership.

### Scope

Application behavior and runtime paths are unchanged. Existing chat, image, projects and memory features form the baseline. Pending PR #26 recovery changes are excluded. Publishing this version does not install, restart or migrate a running application.

[Unreleased]: https://github.com/ThineLord/localgpt/compare/v0.2.1...HEAD
[0.1.0]: https://github.com/ThineLord/localgpt/releases/tag/v0.1.0

[0.2.0]: https://github.com/ThineLord/localgpt/releases/tag/v0.2.0

[0.2.1]: https://github.com/ThineLord/localgpt/releases/tag/v0.2.1
