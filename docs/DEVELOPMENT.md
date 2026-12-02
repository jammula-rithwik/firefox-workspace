# Development

There is no build step. Edit the files in `app`, close Firefox, run
`Install Workspace.cmd`, then open Firefox again. Use a spare copy of Firefox and a spare
profile for experiments.

## Where things are in `workspace.js`

| Section | Job |
|---|---|
| 1 | Saved state |
| 2 | Panel factory |
| 3 | Built-in panels |
| 4 | Added panels |
| 5 | Layout engine |
| 6 | Minimise, maximise, float and drag |
| 7 | Auto-size |
| 8 | Pausing hidden panels |

## Add a built-in panel

1. In section 3, add a panel:

   ```js
   makePanel({ id: "news", icon: "N", name: "News", home: "https://example.com/" });
   ```

2. Add `{ id: "news", h: 1 }` to a column in `DEFAULT_LAYOUT` in section 1.
3. Click **Reset layout** to use the new default.

## Find errors

Open the Browser Console with Ctrl+Shift+J. In `about:config`, `workspace.status` shows
whether the helper loaded.

## Make a package

Commit the changes, then run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\package.ps1 -Version 0.1.0
```

The zip and its SHA-256 file are written to `dist`.
