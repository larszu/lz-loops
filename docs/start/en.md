# LZ Loops · Create loops. Time lyrics. Send your graphics live.

[Deutsch](README.md) · [Download v0.3.0](https://github.com/larszu/lz-loops/releases/tag/v0.3.0) · [Set up MCP](#mcp)

Build a twelve-second opener for an event. Three lines appear over a moving background, four seconds apart. You can make it in the two editors or have your own MCP client create a new project file. The interface is in German, so the steps below use the labels you’ll see on screen.

## Design the loop

1. Choose **Look → Schleier** from the 13 looks. Pick dark blue and turquoise under **Farbe** (colour). Set the loop length to twelve seconds under **Bewegung** (motion).
2. Under **Bildschirm**, match the pixel dimensions of your LED wall or projector. Use **Ausgabe** to check the loop boundary on a second screen.
3. **Code kopieren** copies your settings for reuse. Keep your own image and video files separately.

![Loop studio showing the preview, look picker and second-screen output button](../screenshots/studio-dunkel.png)

## Time three lines

Open **Lyrics**. Save any open draft, choose **Neu** (new) and set **Projekt → Länge (s)** to 12. Click **Loop aus Studio** to bring in the background. Open **Text importieren** and paste these lines.

```text
Der Saal wird leise
Die Bühne wird blau
Der Abend beginnt
```

With the playhead at the start, choose **Direkt auf die Timeline**, set four seconds per line and click **Importieren**. Check the changes at seconds 4 and 8. Try scrolling lyrics under **Song bearbeiten → Lyrics-Ansicht**. Save with **Speichern**. Choose **Live** for output controls or **Exportieren** to render files.

![Abendlicht in the lyrics editor with three four-second clips and one background loop](abend.png)

*The MCP example below produces this timeline. Each new copy gets a unique filename suffix.*

## MCP

The local Model Context Protocol server uses standard input and output (stdio). You need Node.js 22 or later and a client that supports stdio.

1. Choose **Lyrics → System prüfen → MCP-Konfiguration kopieren**. Add the copied `lz-loops` entry to your client. If the client uses a different format, transfer the command, arguments and environment variables from `command`, `args` and `env`. Keep local paths private.
2. Connect and call `lz_catalog` with `{}`. Expect 13 looks including `schleier`. Use `lz_loop` to generate a design code for **Code einfügen**.
3. Pass the contents of [abend.json](abend.json) as arguments to `lz_compose`. This creates a new file. Open that file in **Lyrics → Öffnen**. The sample JSON itself contains only the tool arguments.
4. Pass the returned filename as `file` to `lz_read` or `lz_srt` to check the timing. To create a larger type variant, call `lz_compose` with that filename as `base`, a new `title` and a `style` object with `size` set to 9. The original stays intact.

`lz_list` finds saved projects and imported audio. `lz_align` also requires a local Whisper setup. MCP can read saved content and create files. Live output remains under your control in the app.

**Privacy and cost.** Connect only trusted clients. Check what your agent sends to its provider and what it charges. This example needs no image service. The optional `lz_image` tool appears only when the MCP process runs with `LZ_LOOPS_MCP_IMAGES=1`. External providers may process the prompt and charge for requests. Supply your own keys through the local environment.

## Before the event

- The public [v0.3.0 release of 28 December 2026](https://github.com/larszu/lz-loops/releases/tag/v0.3.0) is free. v0.2.2 is older and v0.2.3 was a draft. Choose macOS (Apple silicon or Intel), Windows x64 or Linux x64 (AppImage).
- Check WebGL2 and test your actual outputs. **System prüfen** lists encoders and optional tools. H.264 requires a compatible encoder. Test Key/Fill with your equipment. DeckLink requires compatible hardware and drivers on macOS.
- Use only material you own or have permission to use. Check rights for importing, projecting, streaming and exporting lyrics, media and recordings separately.
- The [roadmap](https://github.com/larszu/lz-loops/issues/27) includes show planning, a private stage monitor and tablet control. These are outside the feature set of v0.3.0.
