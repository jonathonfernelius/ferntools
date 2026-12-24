# Ferntools

Version 1.1.0

Ferntools is a small, offline-friendly project organizer. Each project has a
kanban board for tasks and a rich-text document for project details and notes.
Projects are saved as individual `.ferntools` files, which contain readable JSON.

## Features

- Create and open project files.
- Reopen up to eight recently opened projects from the start screen.
- Recent entries show the project name, file name, and last-opened date.
- Use the start-screen sidebar for New project, Open project, and PWA install.
- Choose System, Light, or Dark appearance in Settings.
- Add, rename, reorder, and delete board lists.
- Add, edit, move, reorder, and delete cards.
- Add optional descriptions and numeric effort estimates to cards.
- See the number of cards in each list at a glance.
- Write project notes with headings and subheadings, bold, italics, underline,
  strikethrough, text alignment, indentation, links, and ordered or unordered
  lists.
- Install as a PWA and use the app offline after its first load.
- Keep project data in files on your device. Ferntools does not send project
  data to a server.

Recent project names are stored in the browser on your device. Chromium browsers
can remember file handles for direct reopening; other browsers may ask you to
choose the recent file again. Project contents remain in the `.ferntools` files.

## Project files

- `index.html`, `manifest.webmanifest`, and `service-worker.js` stay at the
  project root.
- `scripts/` contains the app JavaScript.
- `styles/` contains the app stylesheet.
- `assets/` contains the wordmark and app icons.

## Run it on your computer

The app has no package dependencies. It needs to be served from `localhost` so
the browser can enable PWA installation and offline support. Do not open
`index.html` by double-clicking it.

### Python

1. Install Python 3 if it is not already installed.
2. Open a terminal in the Ferntools folder.
3. Start a local web server:

   ```bash
   python3 -m http.server 8000
   ```

   On Windows, the command may be:

   ```powershell
   py -m http.server 8000
   ```

4. Open [http://localhost:8000](http://localhost:8000) in Chrome, Edge, or
   another modern browser.
5. Choose **Download the app** on the welcome screen. In Chrome or Edge, accept
   the install prompt; Ferntools then opens in its own window and can be pinned
   to the desktop or taskbar. If the browser does not show an install prompt,
   use its menu and choose **Install Ferntools** or **Add to desktop**. On iPhone
   or iPad, open the page in Safari and choose **Share → Add to Home Screen**.
   The app's files are cached for offline use after they have loaded.

If you change the app icon, uninstall the installed Ferntools app and remove its
old taskbar pin before reinstalling it. Browsers can keep the installed icon
until the app is installed again.

Keep the terminal window open while using the local server. You can stop the
server with `Ctrl+C`. Once the app has been installed and loaded, its cached app
shell can open offline; project files remain available wherever you saved them.

## Working with project files

Choose **Create a project** to start a board. Use **Save** to save the project
as a `.ferntools` file, then open that file in Ferntools when you return. In
browsers that support the File System Access API, Ferntools can update the
selected file directly. Other browsers download a new copy when you save; keep
the newest copy and open it to continue.

Use **Save as** to create another project-file copy. Project file contents are
JSON, so they can also be inspected or backed up with ordinary file tools.

## Browser support notes

The File System Access API is available in Chromium-based browsers such as
Chrome and Edge. Other browsers use standard file selection to open projects
and downloads to save them. Installability and offline behavior depend on the
browser's PWA support.
