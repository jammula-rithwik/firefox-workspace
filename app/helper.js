/* Firefox Workspace helper. install.ps1 copies this into mozilla.cfg.
 * 1. Registers the workspace files, which live in the admin-protected Firefox folder.
 * 2. Makes a small placeholder page the new-tab page and, once, the home page.
 * 3. Shows the workspace over the page area while a placeholder tab is in front.
 *    (Firefox does not allow real browser views inside a normal tab page.)
 * It does NOT change any website's headers, cookies or security rules. */
(function () {
  "use strict";
  const PAGE = "chrome://workspace/content/newtab.html";
  const APP = "chrome://workspace/content/workspace.html";
  const S = Services, Ci = Components.interfaces;

  function attach(win) {
    const gBrowser = win.gBrowser, doc = win.document;
    if (!gBrowser || win.workspaceAttached) return;
    win.workspaceAttached = true;
    if (Array.isArray(win.gInitialPages) && !win.gInitialPages.includes(PAGE)) win.gInitialPages.push(PAGE);
    const area = gBrowser.tabpanels;
    let view = null;
    const fit = () => {
      if (!view) return;
      const r = area.getBoundingClientRect();
      Object.assign(view.style, { left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px" });
    };
    const update = () => {
      const on = gBrowser.selectedBrowser.currentURI.spec === PAGE;
      if (on && !view) {
        view = doc.createXULElement("browser");      // chrome type, like a sidebar
        view.id = "workspace-view";
        view.setAttribute("disablehistory", "true");
        view.setAttribute("src", APP);
        view.style.cssText = "position:fixed;z-index:2;border:0;margin:0;display:block;";
        doc.body.append(view);
        new win.ResizeObserver(fit).observe(area);
        win.addEventListener("resize", fit);
      }
      if (!view) return;
      fit();
      view.style.visibility = on ? "visible" : "hidden";
      view.style.pointerEvents = on ? "auto" : "none";
      view.setAttribute("workspaceshown", on);
      try { view.contentWindow.workspaceShown && view.contentWindow.workspaceShown(on); } catch (e) {}
    };
    gBrowser.tabContainer.addEventListener("TabSelect", update);
    win.workspaceListener = { onLocationChange(wp) { if (wp.isTopLevel) update(); } };
    gBrowser.addProgressListener(win.workspaceListener);
    update();
  }

  try {
    const f = S.dirsvc.get("GreD", Ci.nsIFile);
    f.append("workspace"); f.append("chrome.manifest");
    if (!f.exists()) throw new Error("workspace folder missing");
    Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(f);
    const { AboutNewTab } = ChromeUtils.importESModule("resource:///modules/AboutNewTab.sys.mjs");
    const apply = () => { if (AboutNewTab.newTabURL !== PAGE) AboutNewTab.newTabURL = PAGE; };
    apply();
    S.obs.addObserver((s, t, data) => { if (data !== PAGE) apply(); }, "newtab-url-changed");
    S.obs.addObserver((win) => {
      try { apply(); attach(win); } catch (e) { S.prefs.setStringPref("workspace.status", "v2 window error: " + e); }
    }, "browser-delayed-startup-finished");
    const home = "browser.startup.homepage";
    if (!S.prefs.getBoolPref("workspace.homepage.applied", false)) {
      S.prefs.setStringPref(home, PAGE);
      S.prefs.setBoolPref("workspace.homepage.applied", true);
    }
    S.prefs.setStringPref("workspace.status", "v2 loaded " + new Date().toISOString());
  } catch (e) {
    try { S.prefs.setStringPref("workspace.status", "v2 error: " + e); } catch (e2) {}
    Components.utils.reportError(e);
  }
})();
