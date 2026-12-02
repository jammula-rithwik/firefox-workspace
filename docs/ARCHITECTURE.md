# Architecture

```
Firefox starts
  -> autoconfig.js tells Firefox to run mozilla.cfg (a copy of app/helper.js)
     -> registers chrome://workspace/content/
     -> sets newtab.html as the new-tab page
     -> when that tab is in front, shows workspace.html over the page area
        -> each panel is a <browser> element with its own site
```

## Why it is built this way

- **No iframes.** Many sites block them, and cookie rules break logins inside them.
- **No browser views inside the tab.** Firefox does not allow them in an ordinary tab page.
  The workspace therefore sits above the tab area, like a sidebar.
- **No header or cookie changes.** Each site runs as a top-level page in a content process.

## Loading addresses

`go(url, trusted)` in `workspace.js` only accepts `http` and `https`.

- Addresses the user chose are loaded like text typed in the address bar.
- Links from search results and feeds are loaded without special rights.

## Saved data

The layout, usage scores and added panels are stored in the Firefox preference
`workspace.layout`. Site logins stay in the normal Firefox profile.

## Auto-size

Time spent in a panel raises its score. Scores fade over time, and panel sizes slowly follow
them. The size factor stays between 0.6 and 1.8, with a short extra boost for the active panel.
