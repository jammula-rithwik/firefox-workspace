# Firefox Workspace

A multi-panel workspace for Firefox on Windows. It replaces the new-tab page with
Wikipedia, YouTube, ChatGPT, X and How-To Geek, side by side. Other sites can be added too.

> Experimental. It runs with full browser privileges and may break after a Firefox update.
> Read the code before installing.

![Workspace with five panels](screenshots/workspace.png)

## Features

- Each panel is a real browser view, so sites use their normal logins
- Wikipedia search, YouTube search and How-To Geek headlines inside their panels
- Drag to attach, swap or float panels, and resize the gaps between them
- Minimise, maximise, refresh and go back in each panel
- Auto-size gives more room to the panels you use most
- The layout and added panels are saved

## Screenshots

Taken in a test browser with no accounts signed in.

**Floating panel**

![A Wikipedia panel floating over the layout](screenshots/floating.png)

**Add any site**

![The add panel dialog](screenshots/add-panel.png)

## How it works

Many sites refuse to load in an iframe, and cookie rules stop logins from working there.
Firefox also does not allow real browser views inside an ordinary tab page.

This project uses Firefox autoconfig to register its own page. It places that page over the
browser's content area whenever a workspace tab is in front. Each panel then holds a
top-level `<browser>` element, so website headers and cookie rules are not changed.

| File | Purpose |
|---|---|
| `app/helper.js` | Sets the new-tab page and shows the workspace |
| `app/content/workspace.js` | Panels, layout, dragging and auto-size |
| `app/content/workspace.css` | Styling |
| `app/content/newtab.html` | Placeholder loaded in the tab |
| `install.ps1` | Copies the files into the Firefox folder |

## Install

Needs Windows and Firefox in `C:\Program Files\Mozilla Firefox`. Built against Firefox 161.

The installer overwrites `mozilla.cfg` and `defaults\pref\autoconfig.js`. Do not use it on a
managed computer, or if you already have your own autoconfig files.

1. Download the zip from [Releases](https://github.com/jammula-rithwik/firefox-workspace/releases) and extract it.
2. Close Firefox.
3. Run `Install Workspace.cmd` and accept the administrator prompt.
4. Open Firefox and press Ctrl+T.

To remove it, close Firefox, run `Uninstall Workspace.cmd`, and reset the home page in
Firefox settings.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Development](docs/DEVELOPMENT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Security](SECURITY.md)
- [Changelog](CHANGELOG.md)

## Known limits

- There is one workspace per window, and videos keep playing when you switch tabs.
- F5 does not refresh panels. Use each panel's refresh button.
- YouTube search uses an unofficial endpoint that could change.
- Logins with real accounts have not been fully tested.

This project is not affiliated with Mozilla or any of the sites shown.

## License

[MIT](LICENSE) for the code. Site content shown in the screenshots belongs to its owners.
