/**
 * Entrypoint & Hot-Reload Bootstrap for Antigravity Wallpaper Engine Renderer.
 */
(function initBootModule() {
  const NS = (window.__AGY_WE_NS__ = window.__AGY_WE_NS__ || {});

  function isAntigravityHub(cfg) {
    if (cfg && cfg.allowAnyHost) return true;
    return Boolean(
      window.electronNative || window.nativeStorage || window.agent || window.electronUpdater
    );
  }

  function mount(config) {
    const cfg = config || window.__AGY_WE_CONFIG__ || {};
    if (!cfg.apiBase) return null;
    if (!isAntigravityHub(cfg)) return null;

    if (
      !cfg.forceReload &&
      window.__AGY_WE__ &&
      window.__AGY_WE__.apiBase === cfg.apiBase &&
      window.__AGY_WE__.buildStamp === cfg.buildStamp &&
      document.getElementById('agy-we-ui-root') &&
      document.getElementById('agy-we-bg-layer')
    ) {
      if (typeof window.__AGY_WE__.onNavigate === 'function') {
        window.__AGY_WE__.onNavigate();
      }
      return window.__AGY_WE__;
    }

    if (window.__AGY_WE__ && typeof window.__AGY_WE__.destroy === 'function') {
      try { window.__AGY_WE__.destroy(); } catch {}
    }

    const store = NS.createStore(cfg);
    const wallpaperLayer = NS.createWallpaperLayer(store);
    const glassEngine = NS.createGlassEngine(store);
    const fxParallax = NS.createFxParallax(store);
    let uiPanel = null;
    const monitorView = typeof NS.createMonitorView === 'function'
      ? NS.createMonitorView(store, {
          onBeforeOpen: () => {
            if (uiPanel) uiPanel.setOpen(false);
          },
        })
      : null;
    const composerStats = typeof NS.createComposerStats === 'function'
      ? NS.createComposerStats(store, {
          openMonitor: () => monitorView && monitorView.open(),
        })
      : null;
    uiPanel = NS.createUiPanel(store, wallpaperLayer, {
      openMonitor: () => monitorView && monitorView.open(),
      toggleMonitor: () => monitorView && monitorView.toggle(),
    });

    // Self-heal guard: if React or a route change ever removes our nodes from body, re-attach them
    const keepAliveObs = new MutationObserver(() => {
      if (!document.body) return;
      try { wallpaperLayer.ensureMounted && wallpaperLayer.ensureMounted(); } catch {}
      try { uiPanel.ensureMounted && uiPanel.ensureMounted(); } catch {}
      try { monitorView && monitorView.ensureMounted && monitorView.ensureMounted(); } catch {}
      try { composerStats && composerStats.ensureMounted && composerStats.ensureMounted(); } catch {}
    });
    if (document.body) {
      keepAliveObs.observe(document.body, { childList: true });
    }

    // Initial async hydration
    let updatePollTimer = null;
    Promise.all([
      store.loadSettings().catch(() => null),
      store.loadInventory(false).catch(() => null),
      store.loadPresets().catch(() => null),
      store.loadUpdateStatus().catch(() => null),
    ]).then(() => {
      const s = store.getSettings();
      if (s.fontCustom) {
        store.loadSystemFonts(false).catch(() => {});
      }
      store.emit('all');
      if (s.autoCheckUpdate !== false) {
        updatePollTimer = setTimeout(() => {
          updatePollTimer = null;
          store.loadUpdateStatus().catch(() => {});
        }, 12_000);
      }
    });

    const api = {
      version: cfg.version || '1.2.0',
      buildStamp: cfg.buildStamp || '',
      apiBase: cfg.apiBase,
      store,
      togglePanel: () => uiPanel.toggle(),
      openPanel: () => uiPanel.setOpen(true),
      closePanel: () => uiPanel.setOpen(false),
      toggleMonitor: () => monitorView && monitorView.toggle(),
      openMonitor: () => monitorView && monitorView.open(),
      closeMonitor: () => monitorView && monitorView.close(),
      nextWallpaper: () => wallpaperLayer.pickNextWallpaper(),
      onNavigate: () => {
        try { wallpaperLayer.ensureMounted && wallpaperLayer.ensureMounted(); } catch {}
        try { uiPanel.ensureMounted && uiPanel.ensureMounted(); } catch {}
        try { monitorView && monitorView.ensureMounted && monitorView.ensureMounted(); } catch {}
        try { composerStats && composerStats.ensureMounted && composerStats.ensureMounted(); } catch {}
        try { composerStats && composerStats.refresh && composerStats.refresh(); } catch {}
        try { glassEngine.rescanDom(); } catch {}
      },
      reload: () => Promise.all([store.loadSettings(), store.loadInventory(true), store.loadPresets()]),
      destroy() {
        if (updatePollTimer) { clearTimeout(updatePollTimer); updatePollTimer = null; }
        try { keepAliveObs.disconnect(); } catch {}
        try { composerStats && composerStats.destroy(); } catch {}
        try { monitorView && monitorView.destroy(); } catch {}
        try { uiPanel.destroy(); } catch {}
        try { fxParallax.destroy(); } catch {}
        try { glassEngine.destroy(); } catch {}
        try { wallpaperLayer.destroy(); } catch {}
        if (window.__AGY_WE__ === api) delete window.__AGY_WE__;
      },
    };

    window.__AGY_WE__ = api;
    return api;
  }

  NS.mount = mount;
  if (typeof document !== 'undefined' && window.__AGY_WE_CONFIG__) {
    if (document.body) {
      mount(window.__AGY_WE_CONFIG__);
    } else {
      window.addEventListener('DOMContentLoaded', () => mount(window.__AGY_WE_CONFIG__), { once: true });
    }
  }
})();
