# Bible Presentation Output

Presentation opens in a separate, frameless window so the main Biblia Takatifu
window remains available as the controller. Use **Present** or `Ctrl+P` in the
controller to open the output. Search for a reference or choose a result's
presentation action in the controller to send that passage to the output.
Updates to the controller's selected translation, book, chapter, or verse are
sent to an open presentation window without moving focus away from the
controller. Press `Escape` in the output (or `Ctrl+P` in the controller) to
close the presentation window.

## Controls

- `Left` / `Right`: previous or next available verse.
- At chapter edges, navigation moves to the adjacent chapter listed for the
  selected translation and starts at its first or last available verse. These
  shortcuts also work in the controller while the output is open.
- `Home` / `End`: first or last available verse in the current chapter.
- `Up` / `Down`: increase or decrease presentation font size.
- `F`: toggle fullscreen.
- `B`: toggle blackout; `C`: hide or restore the verse text.
- The presentation toolbar also controls the background, font size, and
  single-verse or three-verse display mode.
- The toolbar and shortcut hints fade after three seconds of inactivity and
  reappear on mouse activity. Keyboard shortcuts continue working while the
  controls stay hidden; the cursor also hides during fullscreen in that state.
- `Ctrl+K` / `Ctrl+/` focuses the controller's global search, including while
  the output is open. `Ctrl+B` toggles the Books sidebar and `Ctrl+D`
  bookmarks the current verse in the controller.

Verse navigation uses the verses returned for the selected chapter, not
assumed consecutive numbering. The output loads the selected chapter through
the existing read-only Bible IPC APIs, so it does not request chapters absent
from that translation.

## Security and scope

The output uses a dedicated `BrowserWindow` with context isolation, sandboxing,
and Node integration disabled. It receives a validated passage target and
specific control commands over narrow IPC methods. Bible reads remain in the
main process; neither renderer receives database or filesystem access.
Fullscreen is controlled through the existing window-control IPC API.
Controller shortcuts do not interfere with typing in editable fields.

The font scale is shared with Read mode and persisted in local storage.
Presentation background and display mode remain synchronized while the output
is open and reset to their defaults when the app is restarted. The output
window can be moved to a projector display and fullscreened there. Remote
control, network presentation, and slide synchronization are not included.
