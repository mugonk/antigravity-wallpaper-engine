/**
 * Antigravity Wallpaper Engine — DeepSeek-Style Liquid Glass Composer Telemetry Bar.
 *
 * Docked directly below the chat composer with three interactive sections:
 *  1. Session Stats  (turns · steps · TPS)    -> Popover: model/tool duration, avg TTFT, TPS
 *  2. Token Usage    (total · cache hit %)    -> Popover: cache hit, uncached in, cache read, output
 *  3. Context Window (mini ring · used %)     -> Popover: multi-segment bar + system/tools/messages breakdown
 *
 * Visually synced 1:1 with Wallpaper Engine's Liquid Glass theme (accent, glass RGB,
 * blur, opacity, dark/light mode, custom UI & mono fonts) via an isolated Shadow DOM.
 */
(function initComposerStatsModule() {
  const NS = (window.__AGY_WE_NS__ = window.__AGY_WE_NS__ || {});

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function hexToRgbTuple(hex, fallback = [10, 22, 34]) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return fallback;
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }

  function fmtTokCompact(n) {
    const v = Math.max(0, Number(n) || 0);
    if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
    if (v >= 1_000_000) {
      const m = v / 1_000_000;
      return `${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.00$/, '')}M`;
    }
    if (v >= 1_000) {
      const k = v / 1_000;
      return `${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')}K`;
    }
    return String(Math.round(v));
  }

  function fmtMaxCtx(n) {
    const v = Math.max(0, Number(n) || 0);
    if (v >= 1_000_000) {
      const m = v / 1_000_000;
      return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (v >= 1_000) {
      return `${Math.round(v / 1_000)}K`;
    }
    return String(Math.round(v));
  }

  function fmtExactTok(n) {
    return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
  }

  function fmtCnDuration(sec) {
    const s = Math.max(0, Number(sec) || 0);
    if (s <= 0) return '0秒';
    if (s < 10) return `${s.toFixed(1).replace(/\.0$/, '')}秒`;
    const total = Math.round(s);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const rem = total % 60;
    if (h > 0) return `${h}小时${m}分`;
    if (m > 0) return `${m}分${rem}秒`;
    return `${rem}秒`;
  }

  function fmtCtxPct(pct) {
    const v = Math.max(0, Math.min(100, Number(pct) || 0));
    if (v > 0 && v < 1) return v.toFixed(1);
    return String(Math.round(v));
  }

  function buildMiniRingSvg(pct, accent, trackColor) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const size = 14;
    const cx = 7;
    const r = 5.2;
    const c = 2 * Math.PI * r;
    const strokeCol = p >= 90 ? '#fb7185' : p >= 75 ? '#fbbf24' : (accent || '#75e6f5');
    const dash = p > 0 ? Math.max(1.8, (p / 100) * c) : 0;
    return `<svg class="cs-ico cs-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="1.9"/>
      ${dash > 0 ? `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${strokeCol}" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${cx} ${cx})" style="filter:drop-shadow(0 0 3px ${strokeCol}88)"/>` : ''}
    </svg>`;
  }

  const ICON_GAUGE = `<svg class="cs-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 14l3.5-3.5"/><path d="M3.34 17a10 10 0 1 1 17.32 0"/><circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none"/></svg>`;
  const ICON_DB = `<svg class="cs-ico" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="8.5" ry="3"/><path d="M3.5 5v14c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3V5"/><path d="M3.5 12c0 1.66 3.8 3 8.5 3s8.5-1.34 8.5-3"/></svg>`;

  function buildCss(theme) {
    const {
      dark, accent, accentRgb, glassRgb, borderRgb,
      blurPx, satPct, glassOn,
      popAlpha, pillHoverAlpha, pillActiveAlpha, headerBarAlpha,
      borderAlpha, borderActiveAlpha, rimTop, rimBot, rimHair, sheenGrad,
      textMain, textSub, textMuted, hairline, trackBg,
      uiFont, monoFont, fontScale,
    } = theme;

    const cardBg = glassOn
      ? `rgba(${glassRgb}, ${popAlpha.toFixed(3)})`
      : (dark ? 'rgba(18, 22, 30, 0.95)' : 'rgba(252, 253, 255, 0.97)');
    const headerBarBg = glassOn
      ? (dark ? `rgba(${glassRgb}, ${headerBarAlpha.toFixed(3)})` : 'rgba(15, 23, 42, 0.055)')
      : (dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.05)');
    const pillHoverBg = glassOn
      ? `rgba(${glassRgb}, ${pillHoverAlpha.toFixed(3)})`
      : (dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)');
    const pillActiveBg = glassOn
      ? `rgba(${glassRgb}, ${pillActiveAlpha.toFixed(3)})`
      : (dark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(15, 23, 42, 0.10)');

    const blurCard = glassOn && blurPx > 0
      ? `blur(${Math.min(48, Math.round(blurPx + 4))}px) saturate(${satPct}%)`
      : 'none';
    const blurPill = glassOn && blurPx > 0
      ? `blur(${blurPx}px) saturate(${Math.max(115, satPct - 10)}%)`
      : 'none';
    const borderCol = `rgba(${borderRgb}, ${borderAlpha.toFixed(3)})`;
    const borderCardCol = `rgba(${borderRgb}, ${Math.min(0.42, Math.max(0.10, borderAlpha * 1.18)).toFixed(3)})`;
    const textShadow = dark && glassOn ? '0 1px 4px rgba(0, 0, 0, 0.62)' : (dark ? 'none' : '0 1px 2px rgba(255, 255, 255, 0.55)');
    const badgeBg = `rgba(${accentRgb}, ${dark ? '0.16' : '0.14'})`;
    const sz = (px) => `${(px * fontScale).toFixed(2)}px`;

    return `
      :host {
        all: initial;
      }
      * {
        box-sizing: border-box;
        -webkit-app-region: no-drag !important;
        app-region: no-drag !important;
      }
      @keyframes csPopIn {
        from { opacity: 0; transform: translate3d(0, 6px, 0) scale(0.985); }
        to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
      }
      .cs-bar {
        position: fixed;
        z-index: 12;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        max-width: calc(100vw - 32px);
        pointer-events: none;
        opacity: 0;
        transform: translate3d(-50%, 0, 0);
        transition: opacity 220ms ease, filter 220ms ease;
        font-family: ${uiFont};
        user-select: none;
        -webkit-user-select: none;
      }
      .cs-bar.visible {
        opacity: 1;
      }
      .cs-bar.is-behind-overlay {
        z-index: 0 !important;
      }
      .cs-bar.is-behind-overlay .cs-item {
        pointer-events: none;
      }
      .cs-bar.is-self-blurred {
        filter: blur(8px);
        opacity: 0.45;
      }
      .cs-item {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 24px;
        padding: 0 9px;
        border-radius: 999px;
        border: 1px solid transparent;
        background: transparent;
        color: ${textSub};
        font-family: ${uiFont};
        font-size: ${sz(11.5)};
        font-weight: 500;
        line-height: 1;
        letter-spacing: 0.01em;
        white-space: nowrap;
        cursor: pointer;
        pointer-events: auto;
        outline: none;
        text-shadow: ${textShadow};
        font-variant-numeric: tabular-nums;
        transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
      }
      .cs-item:hover,
      .cs-item.active {
        background-color: ${pillHoverBg};
        background-image: ${glassOn ? sheenGrad : 'none'};
        border-color: ${borderCol};
        color: ${textMain};
        backdrop-filter: ${blurPill};
        -webkit-backdrop-filter: ${blurPill};
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, ${rimTop}),
          inset 0 -1px 0 rgba(255, 255, 255, ${rimBot}),
          0 4px 14px rgba(0, 0, 0, ${dark ? '0.22' : '0.07'});
      }
      .cs-item.active {
        background-color: ${pillActiveBg};
        border-color: rgba(${accentRgb}, ${borderActiveAlpha.toFixed(3)});
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, ${rimTop}),
          0 0 0 1px rgba(${accentRgb}, 0.18),
          0 6px 18px rgba(0, 0, 0, ${dark ? '0.26' : '0.09'});
      }
      .cs-ico {
        flex-shrink: 0;
        color: ${textMuted};
        opacity: 0.92;
        transition: color 0.16s ease, opacity 0.16s ease;
      }
      .cs-item:hover .cs-ico,
      .cs-item.active .cs-ico {
        color: ${accent};
        opacity: 1;
      }
      .cs-sep {
        opacity: 0.55;
        margin: 0 1px;
      }
      .cs-hi {
        color: ${textMuted};
      }
      .cs-item:hover .cs-hi,
      .cs-item.active .cs-hi {
        color: ${accent};
      }
      .cs-num {
        font-family: ${monoFont};
        font-variant-numeric: tabular-nums;
      }

      /* Floating Liquid Glass Popover Card — calibrated to glass-engine.js optical formula */
      .cs-popover {
        position: fixed;
        z-index: 35;
        width: 292px;
        padding: 10px 12px 12px;
        border-radius: 14px;
        border: 1px solid ${borderCardCol};
        background-color: ${cardBg};
        background-image: ${glassOn ? sheenGrad : 'none'};
        color: ${textMain};
        font-family: ${uiFont};
        backdrop-filter: ${blurCard};
        -webkit-backdrop-filter: ${blurCard};
        box-shadow:
          inset 0 1px 0 rgba(255, 255, 255, ${rimTop}),
          inset 0 -1px 0 rgba(255, 255, 255, ${rimBot}),
          inset 0 0 0 0.5px rgba(255, 255, 255, ${rimHair}),
          0 16px 40px rgba(0, 0, 0, ${dark ? '0.32' : '0.13'});
        pointer-events: auto;
        animation: csPopIn 0.15s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        user-select: none;
        -webkit-user-select: none;
      }
      .cs-popover.hidden {
        display: none;
      }
      .cs-pop-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 9px;
        border-radius: 8px;
        background: ${headerBarBg};
        border: 1px solid rgba(${borderRgb}, ${Math.min(0.16, borderAlpha * 0.65).toFixed(3)});
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, ${(Number(rimTop) * 0.45).toFixed(3)});
      }
      .cs-pop-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: ${sz(12.5)};
        font-weight: 700;
        color: ${textMain};
        min-width: 0;
      }
      .cs-pop-title .cs-ico {
        color: ${accent};
        opacity: 1;
      }
      .cs-pop-title-accent {
        color: ${textMuted};
        font-weight: 600;
      }
      .cs-pop-right {
        font-family: ${monoFont};
        font-size: ${sz(12)};
        font-weight: 700;
        color: ${textMain};
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .cs-badge {
        display: inline-flex;
        align-items: center;
        height: 17px;
        padding: 0 6px;
        border-radius: 999px;
        background: ${badgeBg};
        border: 1px solid rgba(${accentRgb}, 0.36);
        color: ${accent};
        font-size: ${sz(10)};
        font-weight: 600;
        line-height: 1;
      }
      .cs-divider {
        height: 1px;
        margin: 9px 2px 8px;
        background: ${hairline};
      }
      .cs-rows {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 0 2px;
      }
      .cs-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: ${sz(12.5)};
        line-height: 1.35;
      }
      .cs-k {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        color: ${textMuted};
        font-weight: 500;
        min-width: 0;
      }
      .cs-k-plain {
        color: ${textSub};
      }
      .cs-v {
        font-family: ${monoFont};
        font-size: ${sz(12.5)};
        font-weight: 600;
        color: ${textMain};
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      /* Multi-segment context bar (matches DeepSeek Harness screenshot) */
      .cs-ctx-bar {
        display: flex;
        align-items: center;
        gap: 2px;
        height: 7px;
        margin: 10px 2px 12px;
        padding: 1px;
        border-radius: 999px;
        background: ${trackBg};
        box-shadow: inset 0 1px 2px rgba(0, 0, 0, ${dark ? '0.36' : '0.10'});
        overflow: hidden;
      }
      .cs-ctx-seg {
        height: 100%;
        border-radius: 999px;
        min-width: 3px;
        transition: width 0.25s ease;
      }
      .cs-ctx-seg.seg-sys {
        background: #a1a8b3;
        box-shadow: 0 0 6px rgba(161, 168, 179, 0.35);
      }
      .cs-ctx-seg.seg-tools {
        background: #a78bfa;
        box-shadow: 0 0 6px rgba(167, 139, 250, 0.45);
      }
      .cs-ctx-seg.seg-msgs {
        background: #60a5fa;
        box-shadow: 0 0 6px rgba(96, 165, 250, 0.45);
      }
      .cs-swatch {
        width: 9px;
        height: 9px;
        border-radius: 2.5px;
        flex-shrink: 0;
      }
      .cs-swatch.seg-sys { background: #a1a8b3; }
      .cs-swatch.seg-tools { background: #a78bfa; }
      .cs-swatch.seg-msgs { background: #60a5fa; }

      .cs-pop-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 9px;
        padding-top: 7px;
        border-top: 1px solid ${hairline};
        font-size: ${sz(11)};
        color: ${textSub};
      }
      .cs-foot-link {
        border: none;
        background: transparent;
        padding: 2px 6px;
        border-radius: 6px;
        color: ${accent};
        font-family: ${uiFont};
        font-size: ${sz(11)};
        font-weight: 600;
        cursor: pointer;
        transition: background-color 0.14s ease;
      }
      .cs-foot-link:hover {
        background: rgba(${accentRgb}, 0.14);
      }
    `;
  }

  function resolveFontStack(id, builtins, fallback) {
    if (!id) return fallback;
    if (id.startsWith('builtin:')) {
      const found = (builtins || []).find((b) => b.id === id);
      return found ? found.stack : fallback;
    }
    if (id.startsWith('sys:')) {
      const fam = id.slice(4).replace(/["'\\;{}()<>`]/g, '').trim();
      return fam ? `"${fam}", ${fallback}` : fallback;
    }
    return fallback;
  }

  function extractConversationIdFromDom() {
    try {
      const p = String(window.location.pathname || '');
      const mPath = /\/(?:c|conversation|conversations|chat)\/([0-9a-zA-Z_-]{6,128})/i.exec(p);
      if (mPath && mPath[1]) return decodeURIComponent(mPath[1]);

      const h = String(window.location.hash || '');
      const mHash = /\/(?:c|conversation|conversations|chat)\/([0-9a-zA-Z_-]{6,128})/i.exec(h);
      if (mHash && mHash[1]) return decodeURIComponent(mHash[1]);

      const sp = new URLSearchParams(window.location.search || '');
      const qId = sp.get('conversationId') || sp.get('conversation_id') || sp.get('cid');
      if (qId && /^[0-9a-zA-Z_-]{6,128}$/.test(qId)) return qId;

      // Fallback: active conversation link in sidebar
      const activeLink = document.querySelector(
        'a[aria-current="page"][href*="/c/"], a[data-active="true"][href*="/c/"], [aria-selected="true"] a[href*="/c/"], [data-state="active"] a[href*="/c/"]'
      );
      if (activeLink) {
        const href = activeLink.getAttribute('href') || '';
        const mHref = /\/c\/([0-9a-zA-Z_-]{6,128})/i.exec(href);
        if (mHref && mHref[1]) return decodeURIComponent(mHref[1]);
      }
    } catch {}
    return '';
  }

  function isRectVisible(r, vw, vh) {
    return Boolean(
      r &&
      r.width >= 180 &&
      r.height >= 34 &&
      r.bottom > 40 &&
      r.top < vh - 12 &&
      r.right > 60 &&
      r.left < vw - 60
    );
  }

  function findComposerElement() {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;

    // 1. Prefer glass-engine's already-identified composer card
    const tagged = document.querySelectorAll('[data-agy-we-region="composer"], [data-agy-we-region="composer-nofilter"]');
    let best = null;
    let bestBottom = -1;
    for (const el of tagged) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (!isRectVisible(r, vw, vh)) continue;
      if (r.bottom > bestBottom) {
        bestBottom = r.bottom;
        best = el;
      }
    }
    if (best) return best;

    // 2. Fallback when wallpaper is disabled: locate visible chat input card
    const inputs = document.querySelectorAll('textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"]');
    for (const inp of inputs) {
      if (!inp.isConnected) continue;
      if (inp.closest('#agy-we-ui-root, #agy-we-monitor-overlay, #agy-we-composer-stats-root, [role="dialog"], dialog')) {
        continue;
      }
      const ir = inp.getBoundingClientRect();
      if (ir.width < 130 || ir.height < 14 || ir.top < vh * 0.22 || ir.bottom > vh + 10) continue;

      let picked = null;
      let cur = inp.parentElement;
      for (let d = 0; cur && d < 9 && cur !== document.body; d += 1, cur = cur.parentElement) {
        const r = cur.getBoundingClientRect();
        if (r.width > vw * 0.88 || r.height > vh * 0.44) break;
        if (r.width >= 200 && r.height >= 42) {
          const cs = getComputedStyle(cur);
          const rad = parseFloat(cs.borderTopLeftRadius || '0');
          const bw = Math.max(
            parseFloat(cs.borderTopWidth || '0'),
            parseFloat(cs.borderBottomWidth || '0'),
            parseFloat(cs.borderLeftWidth || '0')
          );
          if (rad >= 6 && (bw > 0 || (cs.boxShadow && cs.boxShadow !== 'none') || cs.backgroundColor !== 'rgba(0, 0, 0, 0)')) {
            picked = cur;
          }
        }
      }
      if (picked && isRectVisible(picked.getBoundingClientRect(), vw, vh)) {
        return picked;
      }
    }
    return null;
  }

  function getOverlayState() {
    const focusVeil = document.getElementById('agy-we-focus-veil');
    const focusVeilOpen = Boolean(focusVeil && focusVeil.classList.contains('open'));
    const nativeOpen = Boolean(
      focusVeilOpen ||
      document.documentElement.classList.contains('agy-we-overlay-open') ||
      document.querySelector('[data-agy-we-behind-overlay="1"], [data-agy-we-region="settings-overlay"]')
    );
    const modal = document.getElementById('agy-we-modal');
    const modalBackdrop = document.getElementById('agy-we-modal-backdrop');
    const modalOpen = Boolean(
      (modal && modal.classList.contains('open')) ||
      (modalBackdrop && modalBackdrop.classList.contains('open'))
    );
    const drawer = document.getElementById('agy-we-drawer');
    const drawerOpen = Boolean(drawer && drawer.classList.contains('open'));
    const mon = document.getElementById('agy-we-monitor-overlay');
    const monitorOpen = Boolean(mon && mon.style.display !== 'none' && getComputedStyle(mon).display !== 'none');

    const anyOpen = nativeOpen || modalOpen || drawerOpen || monitorOpen;
    // Focus veil & modal backdrop already paint an 8px GPU blur over everything beneath them
    const blurredByVeil = focusVeilOpen || modalOpen || monitorOpen;
    return { anyOpen, blurredByVeil, nativeOpen, modalOpen, drawerOpen, monitorOpen };
  }

  function createComposerStats(store, helpers = {}) {
    const { openMonitor } = helpers;

    let hostStyle = document.getElementById('agy-we-composer-stats-host-style');
    if (hostStyle) hostStyle.remove();
    hostStyle = document.createElement('style');
    hostStyle.id = 'agy-we-composer-stats-host-style';
    hostStyle.textContent = `
      [data-agy-we-stats-dock="1"] {
        padding-bottom: 30px !important;
      }
    `;
    document.head.appendChild(hostStyle);

    let host = document.getElementById('agy-we-composer-stats-root');
    if (host) host.remove();
    host = document.createElement('div');
    host.id = 'agy-we-composer-stats-root';
    host.setAttribute('data-agy-zh-skip', 'true');
    const shadow = host.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    const barEl = document.createElement('div');
    barEl.className = 'cs-bar';
    barEl.setAttribute('role', 'region');
    barEl.setAttribute('aria-label', '当前会话统计');

    const popEl = document.createElement('div');
    popEl.className = 'cs-popover hidden';
    popEl.setAttribute('role', 'dialog');

    shadow.appendChild(styleEl);
    shadow.appendChild(barEl);
    shadow.appendChild(popEl);

    let activePanel = null; // 'session' | 'tokens' | 'context' | null
    let pinnedPanel = null;
    let hoverOpenTimer = null;
    let hoverCloseTimer = null;
    let isPointerInsidePop = false;
    let isPointerInsideItem = false;

    let currentConvId = '';
    let metrics = null;
    let fetchInFlight = false;
    let lastThemeKey = '';
    let lastBarSig = '';
    let currentComposerEl = null;
    let paddedDockEl = null;
    let composerResizeObs = null;
    let observedComposerEl = null;
    let destroyed = false;

    function observeComposerResize(comp) {
      if (typeof ResizeObserver !== 'function') return;
      if (observedComposerEl === comp) return;
      if (composerResizeObs) {
        try { composerResizeObs.disconnect(); } catch {}
      }
      observedComposerEl = comp || null;
      if (!comp) return;
      composerResizeObs = new ResizeObserver(() => {
        reposition();
      });
      try { composerResizeObs.observe(comp); } catch {}
    }

    function hasActiveChatContent() {
      const p = String(window.location.pathname || '').toLowerCase();
      if (p === '/new' || p.endsWith('/new')) return false;
      if (document.querySelector('[data-agy-we-region="chat-bubble"]')) return true;
      const articles = document.querySelectorAll('article, [data-message-id], [data-role="assistant"], [data-role="user"]');
      return articles.length > 0;
    }

    function readThemeTokens() {
      const s = store.getSettings();
      const wp = store.getActiveWallpaper();
      const dark = document.documentElement.getAttribute('data-agy-we-theme') !== 'light';
      const wpActive = Boolean(s.enabled && wp);
      const glassOn = Boolean(s.glassEnabled !== false && (wpActive || s.composerGlass !== false));

      const accent = (s.themeFollow && wp && wp.schemeColor) ? wp.schemeColor : (s.accent || '#75e6f5');
      const [ar, ag, ab] = hexToRgbTuple(accent, [117, 230, 245]);
      const baseHex = dark ? (s.glassColorDark || '#0a1622') : (s.glassColorLight || '#ffffff');
      const [gr, gg, gb] = hexToRgbTuple(baseHex, dark ? [10, 22, 34] : [255, 255, 255]);

      // Exact optical liquid-glass formula from glass-engine.js
      const clarity = Math.max(0, Math.min(100, Number(s.glassAlpha ?? 40))) / 100;
      const fidelity = Math.max(0, Math.min(100, Number(s.glassFidelity ?? 20))) / 100;
      const blurPx = Math.max(0, Math.min(48, Number(s.blur ?? 9)));
      const borderKnob = Math.max(0, Math.min(1, Number(s.border ?? 0.35)));

      const floorBase = dark ? 0.59 : 0.45;
      const floor = floorBase * fidelity;
      const aGlass = Math.max(0.10, 0.25 - clarity * 0.15);
      const effAlpha = Math.max(dark ? 0.12 : 0.18, Math.min(0.86, floor + aGlass * (1 - floor)));

      // Calibrated translucent layers synced with composer card & user sliders
      const popAlpha = Math.max(dark ? 0.36 : 0.56, Math.min(0.88, effAlpha + (dark ? 0.20 : 0.34)));
      const pillHoverAlpha = Math.min(0.82, effAlpha * 1.04);
      const pillActiveAlpha = Math.min(0.86, effAlpha * 1.32);
      const headerBarAlpha = Math.max(0.24, Math.min(0.68, effAlpha * 1.15));

      const satPct = Math.round(122 + fidelity * 52);
      const sheenTop = ((dark ? 0.10 : 0.36) * (0.45 + fidelity * 0.55)).toFixed(3);
      const sheenMid = ((dark ? 0.026 : 0.11) * (0.45 + fidelity * 0.55)).toFixed(3);
      const sheenBot = ((dark ? 0.006 : 0.02) * (0.45 + fidelity * 0.55)).toFixed(3);
      const sheenGrad = `linear-gradient(180deg, rgba(255,255,255,${sheenTop}) 0%, rgba(255,255,255,${sheenMid}) 38%, rgba(255,255,255,${sheenBot}) 100%)`;

      const borderRgb = dark ? '255, 255, 255' : '15, 23, 42';
      const borderAlpha = Math.max(0.06, borderKnob * (dark ? 0.34 : 0.26));
      const borderActiveAlpha = Math.max(0.32, Math.min(0.75, borderKnob * 0.9 + 0.22));
      const rimTop = ((dark ? 0.22 : 0.62) * (0.40 + fidelity * 0.60)).toFixed(3);
      const rimBot = ((dark ? 0.06 : 0.16) * (0.40 + fidelity * 0.60)).toFixed(3);
      const rimHair = ((dark ? 0.08 : 0.20) * borderKnob).toFixed(3);

      const fonts = store.getSystemFonts();
      const defaultUi = 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif';
      const defaultMono = 'ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace';
      const uiFont = s.fontCustom ? resolveFontStack(s.uiFontFamily, fonts.builtin, defaultUi) : defaultUi;
      const monoFont = s.fontCustom ? resolveFontStack(s.monoFontFamily, fonts.builtinMono, defaultMono) : defaultMono;
      const fontScale = s.fontCustom ? (Math.max(85, Math.min(125, Number(s.uiFontScale) || 100)) / 100) : 1;

      const textMain = s.textColorPrimary || (dark ? '#f9fafb' : '#0f172a');
      const [tr, tg, tb] = hexToRgbTuple(textMain, dark ? [249, 250, 251] : [15, 23, 42]);
      const textSub = `rgba(${tr}, ${tg}, ${tb}, ${dark ? '0.88' : '0.84'})`;
      const textMuted = (s.themeFollow && wp && wp.schemeColor)
        ? accent
        : (s.textColorMuted || accent || (dark ? '#75e6f5' : '#0284c7'));

      return {
        dark,
        accent,
        accentRgb: `${ar}, ${ag}, ${ab}`,
        glassRgb: `${gr}, ${gg}, ${gb}`,
        borderRgb,
        blurPx,
        satPct,
        glassOn,
        popAlpha,
        pillHoverAlpha,
        pillActiveAlpha,
        headerBarAlpha,
        borderAlpha,
        borderActiveAlpha,
        rimTop,
        rimBot,
        rimHair,
        sheenGrad,
        textMain,
        textSub,
        textMuted,
        hairline: dark ? `rgba(255, 255, 255, ${Math.max(0.07, borderAlpha * 0.72).toFixed(3)})` : 'rgba(15, 23, 42, 0.10)',
        trackBg: dark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(15, 23, 42, 0.10)',
        uiFont,
        monoFont,
        fontScale,
      };
    }

    function applyTheme(force = false) {
      const t = readThemeTokens();
      const key = [
        t.dark, t.accent, t.glassRgb, t.blurPx, t.satPct, t.glassOn,
        t.popAlpha.toFixed(3), t.borderAlpha.toFixed(3), t.rimTop,
        t.textMain, t.textMuted, t.uiFont, t.monoFont, t.fontScale.toFixed(3),
      ].join('|');
      if (!force && key === lastThemeKey) return t;
      lastThemeKey = key;
      styleEl.textContent = buildCss(t);
      return t;
    }

    function clearDockPad() {
      if (paddedDockEl) {
        try { paddedDockEl.removeAttribute('data-agy-we-stats-dock'); } catch {}
        paddedDockEl = null;
      }
    }

    function ensureDockPad(composerEl) {
      if (!composerEl || !composerEl.parentElement) {
        clearDockPad();
        return;
      }
      const dockCandidate = composerEl.parentElement;
      if (paddedDockEl === dockCandidate) return;

      const vh = window.innerHeight || 720;
      const r = composerEl.getBoundingClientRect();
      // Only add breathing room when composer sits close to the bottom edge
      if (vh - r.bottom < 30 && dockCandidate !== document.body) {
        clearDockPad();
        dockCandidate.setAttribute('data-agy-we-stats-dock', '1');
        paddedDockEl = dockCandidate;
      } else if (paddedDockEl && paddedDockEl !== dockCandidate) {
        clearDockPad();
      }
    }

    function hasRenderableMetrics(m) {
      if (!m || !m.found) return false;
      return Boolean(
        (m.requestCount || 0) > 0 ||
        (m.totalSteps || 0) > 0 ||
        (m.sessionTotalTokens || 0) > 0 ||
        (m.usedContext || 0) > 0
      );
    }

    function closePopover() {
      if (hoverOpenTimer) { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; }
      if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
      activePanel = null;
      pinnedPanel = null;
      popEl.classList.add('hidden');
      updateItemActiveClasses();
    }

    function updateItemActiveClasses() {
      barEl.querySelectorAll('.cs-item').forEach((btn) => {
        const key = btn.getAttribute('data-panel');
        btn.classList.toggle('active', Boolean(activePanel && key === activePanel));
      });
    }

    function positionPopover(panelKey) {
      const btn = barEl.querySelector(`.cs-item[data-panel="${panelKey}"]`);
      if (!btn) return;
      const br = btn.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      const popW = popEl.offsetWidth || 288;
      const popH = popEl.offsetHeight || 170;

      const centerX = br.left + br.width / 2;
      const left = Math.max(12, Math.min(vw - popW - 12, Math.round(centerX - popW / 2)));
      const top = Math.max(12, Math.min(vh - popH - 12, Math.round(br.top - popH - 10)));

      popEl.style.left = `${left}px`;
      popEl.style.top = `${top}px`;
    }

    function renderPopoverContent(panelKey) {
      if (!panelKey || !metrics) return;
      const m = metrics;
      const turns = Math.max(0, Number(m.userTurns) || 0);
      const steps = Math.max(0, Number(m.totalSteps) || 0);
      const tps = typeof m.avgTps === 'number' && m.avgTps > 0
        ? m.avgTps
        : (typeof m.speedTokPerSec === 'number' && m.speedTokPerSec > 0 ? m.speedTokPerSec : null);

      const footHtml = typeof openMonitor === 'function'
        ? `<div class="cs-pop-foot">
            <span>${escHtml(m.modelName || '当前会话')}</span>
            <button type="button" class="cs-foot-link" data-cs-act="open-monitor">打开算力监控台 →</button>
          </div>`
        : '';

      if (panelKey === 'session') {
        const avgTtftLabel = typeof m.avgTtftSec === 'number' && m.avgTtftSec > 0
          ? `${m.avgTtftSec.toFixed(1)}秒`
          : '—';
        popEl.innerHTML = `
          <div class="cs-pop-hdr">
            <span class="cs-pop-title">${ICON_GAUGE}<span>会话统计</span></span>
            <span class="cs-pop-right">${turns} 轮 ${steps} 步</span>
          </div>
          <div class="cs-divider"></div>
          <div class="cs-rows">
            <div class="cs-row">
              <span class="cs-k">模型用时</span>
              <span class="cs-v">${escHtml(fmtCnDuration(m.modelSec))}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">工具调用用时</span>
              <span class="cs-v">${escHtml(fmtCnDuration(m.toolSec))}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">首 token 平均 (TTFT)</span>
              <span class="cs-v">${escHtml(avgTtftLabel)}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">输出速度 (TPS)</span>
              <span class="cs-v">${tps != null ? `${Math.round(tps)} tok/s` : '—'}</span>
            </div>
          </div>
          ${footHtml}
        `;
      } else if (panelKey === 'tokens') {
        const totalTok = Number(m.sessionTotalTokens) || 0;
        const uncached = Number(m.sessionUncachedIn) || 0;
        const cached = Number(m.sessionCachedIn) || 0;
        const outTok = Number(m.sessionTotalOut) || 0;
        const hitPct = typeof m.sessionCacheHitPct === 'number' ? `${m.sessionCacheHitPct}%` : '—';
        popEl.innerHTML = `
          <div class="cs-pop-hdr">
            <span class="cs-pop-title">${ICON_DB}<span>Token 用量</span></span>
            <span class="cs-pop-right">${escHtml(fmtExactTok(totalTok))} tok</span>
          </div>
          <div class="cs-divider"></div>
          <div class="cs-rows">
            <div class="cs-row">
              <span class="cs-k">缓存命中</span>
              <span class="cs-v">${escHtml(hitPct)}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">未缓存输入</span>
              <span class="cs-v">${escHtml(fmtExactTok(uncached))} tok</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">缓存读取</span>
              <span class="cs-v">${escHtml(fmtExactTok(cached))} tok</span>
            </div>
            <div class="cs-row">
              <span class="cs-k">输出</span>
              <span class="cs-v">${escHtml(fmtExactTok(outTok))} tok</span>
            </div>
          </div>
          ${footHtml}
        `;
      } else if (panelKey === 'context') {
        const used = Math.max(0, Number(m.usedContext) || 0);
        const maxCtx = Math.max(1, Number(m.maxContext) || 200_000);
        const pctStr = fmtCtxPct(m.contextPct);
        const bd = m.contextBreakdown || { systemPrompt: 0, toolDefs: 0, messages: used };
        const sysVal = Math.max(0, Number(bd.systemPrompt) || 0);
        const toolVal = Math.max(0, Number(bd.toolDefs) || 0);
        const msgVal = Math.max(0, Number(bd.messages) || 0);

        const pctOfMax = (v) => (v > 0 ? Math.min(100, (v / maxCtx) * 100) : 0);
        const sysW = pctOfMax(sysVal);
        const toolW = pctOfMax(toolVal);
        const msgW = pctOfMax(msgVal);

        popEl.innerHTML = `
          <div class="cs-pop-hdr">
            <span class="cs-pop-title">
              <span class="cs-pop-title-accent">上下文已用</span>
              <span>${escHtml(pctStr)}%</span>
              ${m.compacted ? '<span class="cs-badge">已压缩</span>' : ''}
            </span>
            <span class="cs-pop-right">~${escHtml(fmtTokCompact(used))} / ${escHtml(fmtMaxCtx(maxCtx))}</span>
          </div>
          <div class="cs-ctx-bar" aria-hidden="true">
            ${sysVal > 0 ? `<div class="cs-ctx-seg seg-sys" style="width:${sysW.toFixed(2)}%"></div>` : ''}
            ${toolVal > 0 ? `<div class="cs-ctx-seg seg-tools" style="width:${toolW.toFixed(2)}%"></div>` : ''}
            ${msgVal > 0 ? `<div class="cs-ctx-seg seg-msgs" style="width:${msgW.toFixed(2)}%"></div>` : ''}
          </div>
          <div class="cs-rows">
            <div class="cs-row">
              <span class="cs-k cs-k-plain"><span class="cs-swatch seg-sys"></span><span>系统提示词</span></span>
              <span class="cs-v">~${escHtml(fmtTokCompact(sysVal))}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k cs-k-plain"><span class="cs-swatch seg-tools"></span><span>工具定义</span></span>
              <span class="cs-v">~${escHtml(fmtTokCompact(toolVal))}</span>
            </div>
            <div class="cs-row">
              <span class="cs-k cs-k-plain"><span class="cs-swatch seg-msgs"></span><span>对话消息</span></span>
              <span class="cs-v">~${escHtml(fmtTokCompact(msgVal))}</span>
            </div>
          </div>
          ${footHtml}
        `;
      }

      const monBtn = popEl.querySelector('[data-cs-act="open-monitor"]');
      if (monBtn) {
        monBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          closePopover();
          if (typeof openMonitor === 'function') openMonitor();
        });
      }
    }

    function openPopover(panelKey, pin = false) {
      if (!panelKey || !hasRenderableMetrics(metrics)) return;
      if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
      activePanel = panelKey;
      if (pin) pinnedPanel = panelKey;
      renderPopoverContent(panelKey);
      popEl.classList.remove('hidden');
      updateItemActiveClasses();
      positionPopover(panelKey);
    }

    function scheduleClosePopover(delayMs = 170) {
      if (pinnedPanel) return;
      if (hoverOpenTimer) { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; }
      if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
      hoverCloseTimer = setTimeout(() => {
        hoverCloseTimer = null;
        if (!pinnedPanel && !isPointerInsidePop && !isPointerInsideItem) {
          closePopover();
        }
      }, delayMs);
    }

    function renderBar() {
      const s = store.getSettings();
      if (s.composerStatsEnabled === false || !hasRenderableMetrics(metrics)) {
        barEl.classList.remove('visible');
        barEl.style.display = 'none';
        closePopover();
        clearDockPad();
        return;
      }

      const theme = applyTheme(false);
      const m = metrics;
      const turns = Math.max(0, Number(m.userTurns) || 0);
      const steps = Math.max(0, Number(m.totalSteps) || 0);
      const tps = typeof m.avgTps === 'number' && m.avgTps > 0
        ? Math.round(m.avgTps)
        : (typeof m.speedTokPerSec === 'number' && m.speedTokPerSec > 0 ? Math.round(m.speedTokPerSec) : null);
      const totalTokLabel = fmtTokCompact(m.sessionTotalTokens || 0);
      const cacheHit = typeof m.sessionCacheHitPct === 'number' ? m.sessionCacheHitPct : null;
      const ctxPctStr = fmtCtxPct(m.contextPct);

      const sig = `${turns}|${steps}|${tps}|${totalTokLabel}|${cacheHit}|${ctxPctStr}|${theme.accent}|${theme.textMain}|${theme.textMuted}|${theme.dark}`;
      if (sig !== lastBarSig) {
        lastBarSig = sig;
        barEl.innerHTML = `
          <button type="button" class="cs-item" data-panel="session" title="会话统计 · ${turns} 轮 ${steps} 步">
            ${ICON_GAUGE}
            <span><span class="cs-num">${turns}</span> 轮 <span class="cs-num">${steps}</span> 步${tps != null ? `<span class="cs-sep">·</span><span class="cs-num">${tps}</span> tok/s` : ''}</span>
          </button>
          <button type="button" class="cs-item" data-panel="tokens" title="Token 用量 · ${fmtExactTok(m.sessionTotalTokens || 0)} tok">
            ${ICON_DB}
            <span class="cs-hi"><span class="cs-num">${escHtml(totalTokLabel)}</span> tok${cacheHit != null ? `<span class="cs-sep">·</span>缓存命中 <span class="cs-num">${cacheHit}%</span>` : ''}</span>
          </button>
          <button type="button" class="cs-item" data-panel="context" title="上下文已用 ${ctxPctStr}%">
            ${buildMiniRingSvg(m.contextPct, theme.accent, theme.trackBg)}
            <span class="cs-num">${escHtml(ctxPctStr)}%</span>
          </button>
        `;
        bindBarItemEvents();
        updateItemActiveClasses();
      }

      if (activePanel) {
        renderPopoverContent(activePanel);
      }
      reposition();
    }

    function bindBarItemEvents() {
      barEl.querySelectorAll('.cs-item').forEach((btn) => {
        const panelKey = btn.getAttribute('data-panel');
        btn.addEventListener('pointerenter', () => {
          isPointerInsideItem = true;
          if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
          if (pinnedPanel && pinnedPanel !== panelKey) {
            openPopover(panelKey, true);
            return;
          }
          if (activePanel === panelKey) return;
          if (hoverOpenTimer) clearTimeout(hoverOpenTimer);
          hoverOpenTimer = setTimeout(() => {
            hoverOpenTimer = null;
            openPopover(panelKey, false);
          }, activePanel ? 45 : 85);
        });
        btn.addEventListener('pointerleave', () => {
          isPointerInsideItem = false;
          scheduleClosePopover(170);
        });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (pinnedPanel === panelKey) {
            closePopover();
          } else {
            openPopover(panelKey, true);
          }
        });
      });
    }

    popEl.addEventListener('pointerenter', () => {
      isPointerInsidePop = true;
      if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = null; }
    });
    popEl.addEventListener('pointerleave', () => {
      isPointerInsidePop = false;
      scheduleClosePopover(170);
    });

    function syncOverlayBlurState() {
      const ov = getOverlayState();
      barEl.classList.toggle('is-behind-overlay', ov.anyOpen);
      // When native Settings opens without focusVeil (full-viewport modal), or drawer opens, apply soft self-blur;
      // when focusVeil / modalBackdrop / monitor is open, host sits strictly beneath it so GPU backdrop-filter blurs it natively!
      barEl.classList.toggle('is-self-blurred', ov.anyOpen && !ov.blurredByVeil);
      if (ov.anyOpen && activePanel) {
        closePopover();
      }
      return ov;
    }

    function reposition() {
      if (destroyed) return;
      const s = store.getSettings();
      if (s.composerStatsEnabled === false || !hasRenderableMetrics(metrics)) {
        barEl.classList.remove('visible', 'is-behind-overlay', 'is-self-blurred');
        barEl.style.display = 'none';
        if (activePanel) closePopover();
        if (s.composerStatsEnabled === false) clearDockPad();
        return;
      }

      ensureMounted();
      syncOverlayBlurState();

      const comp = findComposerElement();
      currentComposerEl = comp;
      observeComposerResize(comp);
      if (!comp) {
        barEl.classList.remove('visible');
        barEl.style.display = 'none';
        if (activePanel) closePopover();
        clearDockPad();
        return;
      }

      ensureDockPad(comp);
      const r = comp.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      if (!isRectVisible(r, vw, vh)) {
        barEl.classList.remove('visible');
        barEl.style.display = 'none';
        if (activePanel) closePopover();
        return;
      }

      const centerX = Math.max(120, Math.min(vw - 120, Math.round(r.left + r.width / 2)));
      const top = Math.min(vh - 27, Math.round(r.bottom + 5));
      barEl.style.display = 'inline-flex';
      barEl.style.left = `${centerX}px`;
      barEl.style.top = `${top}px`;
      barEl.classList.add('visible');

      if (activePanel) {
        positionPopover(activePanel);
      }
    }

    async function refreshMetrics(force = false) {
      if (destroyed) return;
      const s = store.getSettings();
      if (s.composerStatsEnabled === false) {
        renderBar();
        return;
      }
      if (!force && document.hidden) return;
      if (fetchInFlight && !force) return;

      const convId = extractConversationIdFromDom();
      const allowLatestFallback = !convId && hasActiveChatContent();
      const effectiveKey = convId || (allowLatestFallback ? '__latest__' : '');
      const switched = effectiveKey !== currentConvId;
      currentConvId = effectiveKey;

      if (!effectiveKey) {
        // On a brand-new blank chat route without conversation ID, stay clean & hidden
        metrics = null;
        renderBar();
        return;
      }

      if (switched) {
        closePopover();
      }

      fetchInFlight = true;
      try {
        const res = await store.loadConversationMetrics(convId, allowLatestFallback);
        if (destroyed || effectiveKey !== currentConvId) return;
        metrics = res || null;
        renderBar();
      } catch {
        // Keep previous valid metrics on transient errors
      } finally {
        fetchInFlight = false;
      }
    }

    function ensureMounted() {
      if (destroyed || !document.body) return;
      if (!hostStyle.isConnected && document.head) document.head.appendChild(hostStyle);
      // Place host strictly before #agy-we-focus-veil / #agy-we-ui-root so GPU focus-veil & modal-backdrop blur it seamlessly!
      const veil = document.getElementById('agy-we-focus-veil');
      const uiRoot = document.getElementById('agy-we-ui-root');
      const anchor = (veil && veil.parentElement === document.body)
        ? veil
        : (uiRoot && uiRoot.parentElement === document.body ? uiRoot : null);

      if (!host.isConnected) {
        if (anchor) document.body.insertBefore(host, anchor);
        else document.body.appendChild(host);
      } else if (anchor && (host.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_PRECEDING)) {
        // anchor currently precedes host -> move host before anchor so veil stays above host
        document.body.insertBefore(host, anchor);
      }
    }

    ensureMounted();
    applyTheme(true);

    // Event & lifecycle bindings
    const onDocPointerDown = (e) => {
      if (!activePanel) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(popEl) || path.includes(barEl)) return;
      closePopover();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && activePanel) {
        closePopover();
      }
    };
    const onResizeOrScroll = () => reposition();
    const onVisibility = () => {
      if (!document.hidden) {
        refreshMetrics(false);
        reposition();
      }
    };
    const onRouteChange = () => {
      refreshMetrics(true);
      setTimeout(reposition, 120);
      setTimeout(reposition, 380);
    };

    document.addEventListener('pointerdown', onDocPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    document.addEventListener('visibilitychange', onVisibility);

    let themeSyncRaf = null;
    let overlaySyncRaf = null;
    const scheduleThemeSync = () => {
      if (destroyed || themeSyncRaf !== null) return;
      themeSyncRaf = requestAnimationFrame(() => {
        themeSyncRaf = null;
        if (destroyed) return;
        applyTheme(false);
        syncOverlayBlurState();
        renderBar();
      });
    };
    const scheduleOverlaySync = () => {
      if (destroyed || overlaySyncRaf !== null) return;
      overlaySyncRaf = requestAnimationFrame(() => {
        overlaySyncRaf = null;
        if (destroyed) return;
        syncOverlayBlurState();
      });
    };

    const themeObs = new MutationObserver(() => {
      scheduleThemeSync();
    });
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-agy-we-theme', 'class'],
    });

    // Instant sync when focus-veil / settings modal / drawer opens or closes
    const overlayWatchObs = new MutationObserver(() => {
      scheduleOverlaySync();
    });
    const attachOverlayWatch = () => {
      for (const id of ['agy-we-focus-veil', 'agy-we-modal', 'agy-we-modal-backdrop', 'agy-we-drawer']) {
        const el = document.getElementById(id);
        if (el) {
          try { overlayWatchObs.observe(el, { attributes: true, attributeFilter: ['class', 'style'] }); } catch {}
        }
      }
    };
    attachOverlayWatch();
    setTimeout(attachOverlayWatch, 800);

    let lastSubscribedStatsEnabled = null;
    const unsub = store.subscribe((topic) => {
      if (topic === 'settings' || topic === 'inventory' || topic === 'fonts' || topic === 'all') {
        const s = store.getSettings();
        const enabledNow = s.composerStatsEnabled !== false;
        const enabledChanged = lastSubscribedStatsEnabled !== enabledNow;
        lastSubscribedStatsEnabled = enabledNow;
        applyTheme(true);
        if (!enabledNow) {
          renderBar();
        } else {
          if (topic === 'all' || enabledChanged) {
            refreshMetrics(false);
          }
          renderBar();
        }
      }
    });

    // Lightweight timers: fast geometry sync + 2.5s local SQLite stat poll
    let lastHref = window.location.href;
    const pollTimer = setInterval(() => {
      if (destroyed) return;
      const href = window.location.href;
      if (href !== lastHref) {
        lastHref = href;
        onRouteChange();
        return;
      }
      refreshMetrics(false);
    }, 2500);

    const geomTimer = setInterval(() => {
      if (destroyed || document.hidden) return;
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        onRouteChange();
        return;
      }
      reposition();
    }, 550);

    // Initial hydration
    setTimeout(() => {
      refreshMetrics(true);
      reposition();
    }, 260);

    return {
      ensureMounted,
      reposition,
      refresh: () => refreshMetrics(true),
      closePopover,
      destroy() {
        destroyed = true;
        clearInterval(pollTimer);
        clearInterval(geomTimer);
        if (hoverOpenTimer) clearTimeout(hoverOpenTimer);
        if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
        if (themeSyncRaf !== null) { cancelAnimationFrame(themeSyncRaf); themeSyncRaf = null; }
        if (overlaySyncRaf !== null) { cancelAnimationFrame(overlaySyncRaf); overlaySyncRaf = null; }
        unsub();
        themeObs.disconnect();
        try { overlayWatchObs.disconnect(); } catch {}
        if (composerResizeObs) { try { composerResizeObs.disconnect(); } catch {} }
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('resize', onResizeOrScroll);
        window.removeEventListener('scroll', onResizeOrScroll, true);
        window.removeEventListener('popstate', onRouteChange);
        window.removeEventListener('hashchange', onRouteChange);
        document.removeEventListener('visibilitychange', onVisibility);
        clearDockPad();
        try { host.remove(); } catch {}
        try { hostStyle.remove(); } catch {}
      },
    };
  }

  NS.createComposerStats = createComposerStats;
})();
