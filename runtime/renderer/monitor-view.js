/**
 * Antigravity Wallpaper Engine — Ice Liquid Glass Bento Telemetry Monitor.
 *
 * Visually aligned 1:1 with Wallpaper Engine's Floating Glass Settings Modal
 * & DeepSeek-Harness Bento aesthetic:
 *  - Centered floating ice-glass window (with one-click Expand/Modal toggle)
 *    so the live wallpaper remains gracefully visible around the frosted backdrop.
 *  - Clean eyebrow typography, glowing status dots, dark pill monospace readouts,
 *    smooth glowing SVG area sparkline, thin luminous rings, and single-hue
 *    accent matrix synced live with the user's glass color, blur, accent & fonts.
 *  - Shortcut: Ctrl+Alt+M to toggle, Esc to close.
 */
(function initMonitorViewModule() {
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

  function fmtTok(n) {
    const v = Number(n) || 0;
    if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(v >= 100_000 ? 0 : 1)}K`;
    return String(Math.round(v));
  }

  function fmtUsd(v) {
    const n = Number(v) || 0;
    if (n >= 1000) return `$${n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
    if (n >= 0.01 || n === 0) return `$${n.toFixed(2)}`;
    return `$${n.toFixed(4)}`;
  }

  function fmtCny(v) {
    return `¥${Math.round((Number(v) || 0) * 7.25).toLocaleString('en-US')}`;
  }

  function fmtDur(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s === 0) return '0s';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(rem).padStart(2, '0')}s`;
    return `${rem}s`;
  }

  function fmtRelTime(ms) {
    const t = Number(ms) || 0;
    if (!t) return '—';
    const diff = Math.max(0, Date.now() - t);
    const min = Math.floor(diff / 60000);
    if (min < 2) return '刚刚';
    if (min < 60) return `${min}m 前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h 前`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day}d 前`;
    return new Date(t).toISOString().slice(0, 10);
  }

  function fmtResetTime(iso) {
    if (!iso) return '';
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return '';
    const diffMs = ts - Date.now();
    if (diffMs <= 60_000) return '即将重置';
    const totalMin = Math.ceil(diffMs / 60_000);
    const days = Math.floor(totalMin / 1440);
    const hrs = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    const d = new Date(ts);
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (days > 0) return `${days}d ${hrs}h · ${hhmm}`;
    if (hrs > 0) return `${hrs}h${mins > 0 ? `${mins}m` : ''} · ${hhmm}`;
    return `${mins}m · ${hhmm}`;
  }

  function modelDotColor(name, fallbackAccent) {
    const n = String(name || '').toLowerCase();
    if (n.includes('neon')) return '#818cf8';
    if (n.includes('hydrogen')) return '#38bdf8';
    if (n.includes('argon')) return '#2dd4bf';
    if (n.includes('carbon')) return '#34d399';
    if (n.includes('claude') || n.includes('opus') || n.includes('sonnet')) return '#f472b6';
    if (n.includes('flash')) return '#75e6f5';
    return fallbackAccent || '#75e6f5';
  }

  function collectQuotaWindows(quotas) {
    const rows = [];
    for (const q of Array.isArray(quotas) ? quotas : []) {
      const ws = Array.isArray(q.windows) && q.windows.length
        ? q.windows
        : (typeof q.remainingFraction === 'number'
          ? [{ label: '', remainingFraction: q.remainingFraction, resetTime: q.resetTime || '' }]
          : []);
      const validWs = ws.filter((w) => typeof w.remainingFraction === 'number');
      if (!validWs.length) continue;
      rows.push({
        name: q.name || 'Model Pool',
        windows: validWs.map((w) => ({
          label: w.label || (w.window === '5h' ? '5 小时' : w.window === 'weekly' ? '周额度' : '配额'),
          window: w.window || '',
          pct: Math.max(0, Math.min(100, Math.round(w.remainingFraction * 100))),
          resetTime: w.resetTime || '',
        })),
      });
    }
    return rows;
  }

  /* ── Luminous Thin Ring SVG (matched to Wallpaper Engine's refined thin strokes) ── */
  function buildThinRingSvg(segments, centerTop, centerSub, trackColor, textColor, mutedColor, size = 126) {
    const cx = size / 2;
    const r = Math.round(size * 0.39);
    const c = 2 * Math.PI * r;
    const total = segments.reduce((acc, s) => acc + Math.max(0, Number(s.value) || 0), 0);
    const nonZero = segments.filter((s) => (Number(s.value) || 0) > 0);
    const gap = nonZero.length > 1 ? 4.5 : 0;
    let offset = 0;
    const arcs = total > 0 ? nonZero.map((s) => {
      const len = (s.value / total) * c;
      const dash = Math.max(2, len - gap);
      const html = `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${s.color}" stroke-width="8.5" stroke-linecap="round" stroke-dasharray="${dash.toFixed(2)} ${(c - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cx})" style="filter:drop-shadow(0 0 4px ${s.color}55)"/>`;
      offset += len;
      return html;
    }).join('') : '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;overflow:visible;">
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="8.5"/>
      <circle cx="${cx}" cy="${cx}" r="${r - 11}" fill="none" stroke="${trackColor}" stroke-width="1" stroke-dasharray="2 4" opacity="0.7"/>
      ${arcs}
      <text x="${cx}" y="${cx - 3}" text-anchor="middle" fill="${textColor}" font-size="15.5" font-weight="800" style="font-variant-numeric:tabular-nums;">${escHtml(centerTop)}</text>
      <text x="${cx}" y="${cx + 14}" text-anchor="middle" fill="${mutedColor}" font-size="10" font-weight="600">${escHtml(centerSub)}</text>
    </svg>`;
  }

  function buildMiniProgressRing(pct, topLabel, subLabel, accent, trackColor, textColor, mutedColor, size = 50) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const cx = size / 2;
    const r = Math.round(size * 0.41);
    const c = 2 * Math.PI * r;
    const col = p >= 85 ? '#fb7185' : p >= 65 ? '#fbbf24' : (accent || '#75e6f5');
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;overflow:visible;">
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="3.6"/>
      <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${col}" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - p / 100)).toFixed(2)}" transform="rotate(-90 ${cx} ${cx})" style="filter:drop-shadow(0 0 4px ${col}66)"/>
      <text x="${cx}" y="${subLabel ? cx - 1 : cx + 4}" text-anchor="middle" fill="${textColor}" font-size="10.5" font-weight="800">${escHtml(topLabel)}</text>
      ${subLabel ? `<text x="${cx}" y="${cx + 10}" text-anchor="middle" fill="${mutedColor}" font-size="8" font-weight="600">${escHtml(subLabel)}</text>` : ''}
    </svg>`;
  }

  /* ── Custom Geometric SVG Milestone Badge (replaces system emoji) ── */
  function buildMilestoneBadgeSvg(code, theme) {
    const c = theme.accent || '#75e6f5';
    const glyphs = {
      // L1 微光初醒: four-point ice star
      spark: `<path d="M12 3.2L13.9 9.3L20 11.2L13.9 13.1L12 19.2L10.1 13.1L4 11.2L10.1 9.3Z" stroke="${c}" stroke-width="1.7" stroke-linejoin="round" fill="rgba(${theme.accentRgb},0.18)"/>`,
      // L2 零重漫游者: dual zero-g orbit rings
      drifter: `<circle cx="12" cy="12" r="3" fill="${c}"/><ellipse cx="12" cy="12" rx="8.5" ry="4" transform="rotate(-28 12 12)" stroke="${c}" stroke-width="1.6" fill="none"/><ellipse cx="12" cy="12" rx="8.5" ry="4" transform="rotate(34 12 12)" stroke="${c}" stroke-width="1.2" opacity="0.65" fill="none"/>`,
      // L3 轨道编织者: crystalline hexagon lattice
      weaver: `<polygon points="12,3 19.5,7.4 19.5,16.6 12,21 4.5,16.6 4.5,7.4" stroke="${c}" stroke-width="1.6" fill="rgba(${theme.accentRgb},0.14)"/><polygon points="12,7.2 16,9.5 16,14.5 12,16.8 8,14.5 8,9.5" stroke="${c}" stroke-width="1.3" fill="none"/><circle cx="12" cy="12" r="1.6" fill="${c}"/>`,
      // L4 星轨领航员: precision astrolabe / star-orbit compass
      navigator: `<circle cx="12" cy="12" r="8.2" stroke="${c}" stroke-width="1.5" stroke-dasharray="3.2 2.4" opacity="0.72" fill="none"/><polygon points="12,3.6 14.3,9.7 20.4,12 14.3,14.3 12,20.4 9.7,14.3 3.6,12 9.7,9.7" stroke="${c}" stroke-width="1.55" stroke-linejoin="round" fill="rgba(${theme.accentRgb},0.22)"/><circle cx="12" cy="12" r="2" fill="${c}"/>`,
      // L5 引力跃迁者: gravity wave prism
      voyager: `<polygon points="12,3.2 20,17.8 4,17.8" stroke="${c}" stroke-width="1.6" stroke-linejoin="round" fill="rgba(${theme.accentRgb},0.16)"/><path d="M7.8 14.2Q12 9.2 16.2 14.2" stroke="${c}" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="12" cy="9.2" r="1.6" fill="${c}"/>`,
      // L6 奇点观测者: luminous event horizon ring
      singularity: `<circle cx="12" cy="12" r="4.2" fill="${c}"/><ellipse cx="12" cy="12" rx="9.4" ry="3.2" transform="rotate(-18 12 12)" stroke="${c}" stroke-width="1.7" fill="none"/><circle cx="12" cy="12" r="7.4" stroke="${c}" stroke-width="1.1" opacity="0.55" fill="none"/>`,
    };
    const inner = glyphs[code] || glyphs.navigator;
    return `<span class="ms-badge" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none">${inner}</svg></span>`;
  }

  /* ── Period-Aware Trend Series Builder ── */
  function buildTrendSeries(period, dash) {
    const heatmap = Array.isArray(dash?.heatmap) ? dash.heatmap : [];
    const hourlyToday = Array.isArray(dash?.hourlyToday) ? dash.hourlyToday : [];
    const daily14 = Array.isArray(dash?.daily14) ? dash.daily14 : [];

    if (period === 'today') {
      const items = hourlyToday.map((h) => ({
        date: h.date,
        shortLabel: h.label || `${String(h.hour).padStart(2, '0')}:00`,
        fullLabel: `今日 ${h.label || `${String(h.hour).padStart(2, '0')}:00`}`,
        tokens: h.tokens || 0,
        costUsd: h.costUsd || 0,
        requests: h.requests || 0,
        sessions: h.sessions || 0,
      }));
      return {
        eyebrow: 'TODAY · 24H PULSE',
        titlePrefix: '今日分时趋势',
        hintText: '悬停曲线节点查看每小时明细',
        items,
      };
    }

    if (period === 'week') {
      const slice = heatmap.length ? heatmap.slice(-7) : daily14.slice(-7);
      return {
        eyebrow: '7-DAY PULSE',
        titlePrefix: '近 7 天趋势',
        hintText: '悬停曲线节点查看每日明细',
        items: slice.map((d) => ({
          ...d,
          shortLabel: d.date.slice(5),
          fullLabel: d.date,
        })),
      };
    }

    if (period === 'month') {
      const slice = heatmap.length ? heatmap.slice(-30) : daily14;
      return {
        eyebrow: '30-DAY PULSE',
        titlePrefix: '近 30 天趋势',
        hintText: '悬停曲线节点查看每日明细',
        items: slice.map((d) => ({
          ...d,
          shortLabel: d.date.slice(5),
          fullLabel: d.date,
        })),
      };
    }

    // 'all': start from first active day (at least last 14 days); group by week if span > 35 days
    const firstActive = heatmap.findIndex((d) => (d.tokens || 0) > 0 || (d.requests || 0) > 0);
    const startIdx = firstActive === -1
      ? Math.max(0, heatmap.length - 14)
      : Math.min(firstActive, Math.max(0, heatmap.length - 14));
    const span = heatmap.length ? heatmap.slice(startIdx) : daily14;

    if (span.length > 35) {
      const weekly = [];
      for (let i = 0; i < span.length; i += 7) {
        const chunk = span.slice(i, i + 7);
        if (!chunk.length) continue;
        const first = chunk[0].date;
        const last = chunk[chunk.length - 1].date;
        weekly.push({
          date: `${first} ~ ${last.slice(5)}`,
          shortLabel: first.slice(5),
          fullLabel: `${first} ~ ${last.slice(5)}`,
          tokens: chunk.reduce((a, d) => a + (d.tokens || 0), 0),
          costUsd: chunk.reduce((a, d) => a + (d.costUsd || 0), 0),
          requests: chunk.reduce((a, d) => a + (d.requests || 0), 0),
          sessions: chunk.reduce((a, d) => a + (d.sessions || 0), 0),
        });
      }
      return {
        eyebrow: `ALL-TIME · ${weekly.length}W PULSE`,
        titlePrefix: '全时段按周趋势',
        hintText: '悬停曲线节点查看每周汇总明细',
        items: weekly,
      };
    }

    return {
      eyebrow: `ALL-TIME · ${span.length}D PULSE`,
      titlePrefix: `全时段趋势（${span.length} 天）`,
      hintText: '悬停曲线节点查看每日明细',
      items: span.map((d) => ({
        ...d,
        shortLabel: d.date.slice(5),
        fullLabel: d.date,
      })),
    };
  }

  /* ── Smooth Luminous Area Sparkline SVG (adapts dynamically to active time period) ── */
  function buildSmoothAreaChart(trend, mode, theme) {
    const series = (trend && Array.isArray(trend.items)) ? trend.items : [];
    if (!series.length) {
      return '<div class="empty-state">该时段暂无用量轨迹</div>';
    }
    const W = 540;
    const H = 166;
    const padL = 16;
    const padR = 16;
    const padT = 22;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = series.map((d) => (mode === 'usd' ? d.costUsd : d.tokens));
    const maxV = Math.max(0.0001, ...vals);
    const pts = series.map((d, i) => {
      const x = series.length === 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
      const ratio = vals[i] > 0 ? Math.max(0.04, vals[i] / maxV) : 0;
      const y = padT + plotH * (1 - ratio);
      return { x, y, v: vals[i], d };
    });

    // Build smooth cubic Bezier path
    let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const cx1 = (p0.x + p1.x) / 2;
      linePath += ` C ${cx1.toFixed(1)} ${p0.y.toFixed(1)}, ${cx1.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const baseY = (padT + plotH).toFixed(1);
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;

    const gridLines = [0.25, 0.5, 0.75, 1].map((r) => {
      const gy = (padT + plotH * (1 - r)).toFixed(1);
      return `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="${theme.hairline}" stroke-dasharray="3 5"/>`;
    }).join('');

    // Evenly spaced X-axis ticks (no awkward crowding near first/last tick)
    const tickSet = new Set();
    const n = pts.length;
    if (n <= 8) {
      for (let i = 0; i < n; i++) tickSet.add(i);
    } else {
      const targetTicks = 7;
      for (let k = 0; k < targetTicks; k++) {
        tickSet.add(Math.round((k * (n - 1)) / (targetTicks - 1)));
      }
    }

    const peakIdx = vals.reduce((best, v, i) => (v > vals[best] ? i : best), 0);
    const dense = n > 20;

    const nodes = pts.map((p, i) => {
      const isPeak = i === peakIdx && p.v > 0;
      const label = p.v > 0 ? (mode === 'usd' ? fmtUsd(p.v) : fmtTok(p.v)) : '';
      const tip = `${p.d.fullLabel} · 美元 ${fmtUsd(p.d.costUsd)} (${fmtCny(p.d.costUsd)}) · Token ${fmtTok(p.d.tokens)} · ${p.d.requests} 次调用`;
      const showTick = tickSet.has(i);
      const dotR = isPeak ? 4.4 : (p.v > 0 ? (dense ? 2.6 : 3.2) : (dense ? 1.5 : 2));
      return `
        <g class="spark-pt" data-day-idx="${i}">
          <title>${escHtml(tip)}</title>
          <line x1="${p.x.toFixed(1)}" y1="${padT}" x2="${p.x.toFixed(1)}" y2="${baseY}" class="spark-guide"/>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${dense ? 9 : 12}" fill="transparent" class="spark-hit"/>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${dotR}" fill="${p.v > 0 ? theme.accent : theme.textMuted}" stroke="${theme.dark ? '#07111d' : '#ffffff'}" stroke-width="1.5" class="spark-dot"/>
          ${isPeak ? `<text x="${Math.min(W - 36, Math.max(36, p.x)).toFixed(1)}" y="${Math.max(12, p.y - 10).toFixed(1)}" text-anchor="middle" fill="${theme.accent}" font-size="10" font-weight="700" font-family="ui-monospace,Consolas,monospace">${escHtml(label)}</text>` : ''}
          ${showTick ? `<text x="${Math.min(W - 18, Math.max(18, p.x)).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="${theme.textMuted}" font-size="9.5" font-family="ui-monospace,Consolas,monospace">${escHtml(p.d.shortLabel)}</text>` : ''}
        </g>
      `;
    }).join('');

    return `
      <div class="spark-wrap">
        <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" class="spark-svg">
          <defs>
            <linearGradient id="weMonAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${theme.accent}" stop-opacity="${theme.dark ? '0.36' : '0.30'}"/>
              <stop offset="68%" stop-color="${theme.accent}" stop-opacity="0.06"/>
              <stop offset="100%" stop-color="${theme.accent}" stop-opacity="0"/>
            </linearGradient>
            <linearGradient id="weMonLineGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="${theme.accent}"/>
              <stop offset="55%" stop-color="#60a5fa"/>
              <stop offset="100%" stop-color="#c084fc"/>
            </linearGradient>
          </defs>
          ${gridLines}
          <path d="${areaPath}" fill="url(#weMonAreaGrad)"/>
          <path d="${linePath}" fill="none" stroke="url(#weMonLineGrad)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 0 6px rgba(${theme.accentRgb},0.55))"/>
          ${nodes}
        </svg>
        <div class="spark-readout" id="monSparkReadout">
          <span>${escHtml(trend.hintText || '悬停曲线节点查看明细')}</span>
          <span class="pill-mono">峰值 ${vals[peakIdx] > 0 ? `${series[peakIdx].shortLabel} · ${mode === 'usd' ? fmtUsd(vals[peakIdx]) : fmtTok(vals[peakIdx])}` : '—'}</span>
        </div>
      </div>
    `;
  }

  function buildMonitorCss(theme) {
    const {
      dark, accent, accentRgb, glassRgb, blurPx, glassEnabled, expanded,
      textMain, textSub, textMuted, borderCol, hairline, innerTop, trackBg, subCardBg,
      uiFont, monoFont,
    } = theme;

    const modalBg = dark
      ? `rgba(${glassRgb}, ${glassEnabled ? 0.68 : 0.94})`
      : `rgba(250, 252, 255, ${glassEnabled ? 0.82 : 0.96})`;
    const sheen = dark
      ? 'linear-gradient(180deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.03) 36%, rgba(255,255,255,0.005) 100%)'
      : 'linear-gradient(180deg, rgba(255,255,255,0.62) 0%, rgba(255,255,255,0.18) 38%, rgba(255,255,255,0.02) 100%)';
    const bCardBg = dark ? 'rgba(2, 8, 18, 0.28)' : 'rgba(255, 255, 255, 0.54)';
    const bCardHover = dark ? 'rgba(2, 8, 18, 0.36)' : 'rgba(255, 255, 255, 0.72)';
    const segBg = dark ? 'rgba(2, 8, 18, 0.28)' : 'rgba(15, 23, 42, 0.06)';
    const pillBg = dark ? 'rgba(2, 6, 16, 0.48)' : 'rgba(15, 23, 42, 0.07)';
    const inputBg = dark ? 'rgba(4, 10, 18, 0.38)' : 'rgba(255, 255, 255, 0.72)';
    const tabActBg = dark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.88)';
    const blurModal = glassEnabled ? `blur(${Math.max(18, blurPx + 14)}px) saturate(170%) brightness(1.03)` : 'none';

    return `
      * {
        box-sizing: border-box;
        -webkit-app-region: no-drag !important;
        app-region: no-drag !important;
      }
      @keyframes weMonBackdropIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes weMonModalPop {
        from { opacity: 0; transform: translateY(10px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .backdrop {
        position: fixed;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: ${expanded ? '14px' : '22px'};
        background: ${dark ? 'rgba(2, 6, 16, 0.44)' : 'rgba(241, 245, 249, 0.38)'};
        backdrop-filter: blur(7px);
        -webkit-backdrop-filter: blur(7px);
        font-family: ${uiFont};
        color: ${textMain};
        animation: weMonBackdropIn 180ms ease;
      }
      .window {
        position: relative;
        width: ${expanded ? 'min(1380px, 97vw)' : 'min(1040px, 92vw)'};
        height: ${expanded ? 'min(92vh, 940px)' : 'min(790px, 88vh)'};
        display: flex;
        flex-direction: column;
        border-radius: 18px;
        border: 1px solid ${dark ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.14)'};
        background-color: ${modalBg};
        background-image: ${sheen};
        backdrop-filter: ${blurModal};
        -webkit-backdrop-filter: ${blurModal};
        box-shadow: ${dark
          ? 'inset 0 1px 0 rgba(255,255,255,0.28), 0 28px 80px rgba(0,0,0,0.58)'
          : 'inset 0 1px 0 rgba(255,255,255,0.86), 0 24px 68px rgba(15,23,42,0.18)'};
        overflow: hidden;
        transition: width 240ms cubic-bezier(0.22, 1, 0.36, 1), height 240ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .window.entering { animation: weMonModalPop 240ms cubic-bezier(0.22, 1, 0.36, 1); }

      /* Header — 1:1 aligned with #agy-we-modal .agy-we-modal-hdr */
      .win-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 15px 20px 10px;
        gap: 12px;
        flex-wrap: wrap;
      }
      .win-title-wrap {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
      }
      .glow-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex: none;
        background: ${accent};
        box-shadow: 0 0 10px ${accent};
      }
      .win-title {
        font-size: 16px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .win-count {
        font-size: 11.5px;
        font-family: ${monoFont};
        color: ${textMuted};
        padding: 1px 7px;
        border-radius: 999px;
        background: ${pillBg};
        border: 1px solid ${hairline};
      }
      .win-sub {
        font-size: 12px;
        color: ${dark ? accent : '#0369a1'};
        opacity: 0.9;
        margin-left: auto;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .hdr-actions { display: flex; align-items: center; gap: 6px; flex: none; }

      .we-btn {
        border: 1px solid ${borderCol};
        background: ${dark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)'};
        color: ${textMain};
        border-radius: 9px;
        padding: 5px 11px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
      }
      .we-btn:hover {
        background: ${dark ? 'rgba(255,255,255,0.13)' : 'rgba(15,23,42,0.11)'};
        border-color: rgba(${accentRgb}, 0.55);
      }
      .we-btn:active { transform: scale(0.97); }
      .we-btn.primary {
        background: ${accent};
        border-color: transparent;
        color: #09131d;
        font-weight: 700;
      }

      /* Navigation & Period Bar — 1:1 aligned with #agy-we-modal .agy-we-tabs */
      .win-nav-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 20px 12px;
        flex-wrap: wrap;
      }
      .we-tabs {
        flex: 1;
        min-width: 240px;
        display: flex;
        padding: 3px;
        border-radius: 12px;
        border: 1px solid ${borderCol};
        background: ${segBg};
        gap: 2px;
      }
      .we-tab {
        flex: 1;
        border: 1px solid transparent;
        background: transparent;
        color: ${textMuted};
        padding: 6px 10px;
        border-radius: 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: all 0.16s ease;
      }
      .we-tab:hover { color: ${textMain}; }
      .we-tab.active {
        color: ${dark ? '#ffffff' : '#0f172a'};
        background: ${tabActBg};
        border-color: ${dark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.10)'};
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.18);
      }
      .tab-badge {
        font-size: 10px;
        font-family: ${monoFont};
        padding: 0 5px;
        border-radius: 999px;
        background: ${pillBg};
        color: ${dark ? accent : '#0369a1'};
      }
      .we-seg {
        display: inline-flex;
        padding: 3px;
        border-radius: 10px;
        border: 1px solid ${borderCol};
        background: ${segBg};
        gap: 2px;
      }
      .we-seg button {
        border: 0;
        background: transparent;
        color: ${textMuted};
        padding: 5px 10px;
        border-radius: 7px;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .we-seg button:hover { color: ${textMain}; }
      .we-seg button.active {
        background: ${accent};
        color: #09131d;
        font-weight: 700;
      }

      /* Scrollable Body */
      .win-body {
        flex: 1;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 4px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .win-body::-webkit-scrollbar { width: 6px; height: 6px; }
      .win-body::-webkit-scrollbar-thumb {
        background: ${dark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)'};
        border-radius: 999px;
      }

      /* Bento Cards — matched to bento-dark.png & .agy-we-ext-card */
      .bento-card {
        border: 1px solid ${borderCol};
        border-radius: 14px;
        background: ${bCardBg};
        padding: 15px 17px;
        display: flex;
        flex-direction: column;
        gap: 11px;
        box-shadow: inset 0 1px 0 ${innerTop};
        transition: border-color 0.16s ease, background 0.16s ease;
      }
      .bento-card:hover {
        border-color: rgba(${accentRgb}, ${dark ? 0.36 : 0.42});
        background: ${bCardHover};
      }
      .bento-hdr {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 10px;
      }
      .eyebrow {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.09em;
        text-transform: uppercase;
        color: ${dark ? accent : '#0284c7'};
        font-family: ${monoFont};
        margin-bottom: 2px;
      }
      .card-title {
        font-size: 13.5px;
        font-weight: 700;
        color: ${textMain};
        margin: 0;
      }
      .pill-mono {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 8px;
        border-radius: 999px;
        background: ${pillBg};
        border: 1px solid ${hairline};
        font-family: ${monoFont};
        font-size: 11px;
        color: ${textSub};
        white-space: nowrap;
      }
      .pill-mono b { color: ${textMain}; font-weight: 700; }

      .bento-row-hero { display: grid; grid-template-columns: 1.48fr 1fr; gap: 14px; }
      .bento-row-2 { display: grid; grid-template-columns: 1.3fr 1fr; gap: 14px; }
      .bento-row-eq { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
      .bento-row-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
      @media (max-width: 860px) {
        .bento-row-hero, .bento-row-2, .bento-row-eq, .bento-row-3 { grid-template-columns: 1fr; }
      }

      /* Hero Consumption Metric Display */
      .hero-main {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 14px;
        flex-wrap: wrap;
      }
      .hero-num {
        font-size: 32px;
        font-weight: 800;
        letter-spacing: -0.03em;
        line-height: 1.05;
        font-variant-numeric: tabular-nums;
        color: ${textMain};
      }
      .hero-usd {
        font-size: 22px;
        font-weight: 800;
        font-family: ${monoFont};
        color: ${dark ? accent : '#0284c7'};
        text-shadow: ${dark ? `0 0 18px rgba(${accentRgb}, 0.35)` : 'none'};
      }
      .hero-cny {
        font-size: 11.5px;
        color: ${textMuted};
        font-family: ${monoFont};
        margin-left: 6px;
      }

      /* Segmented Luminous Ratio Bar */
      .ratio-bar {
        display: flex;
        height: 8px;
        border-radius: 999px;
        overflow: hidden;
        background: ${trackBg};
        gap: 2px;
      }
      .ratio-seg { height: 100%; border-radius: 999px; transition: width 0.25s ease; }
      .ratio-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 14px;
        font-size: 11px;
        color: ${textSub};
      }
      .ratio-legend span { display: inline-flex; align-items: center; gap: 5px; }
      .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex: none; }

      .mini-stat-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        padding-top: 2px;
      }
      @media (max-width: 640px) { .mini-stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .mini-stat {
        border: 1px solid ${hairline};
        border-radius: 10px;
        padding: 8px 10px;
        background: ${subCardBg};
      }
      .mini-stat-k { font-size: 10.5px; color: ${textMuted}; }
      .mini-stat-v {
        font-size: 14px;
        font-weight: 700;
        color: ${textMain};
        font-family: ${monoFont};
        margin-top: 3px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .mini-stat-s {
        font-size: 10px;
        color: ${dark ? accent : '#0369a1'};
        opacity: 0.88;
        margin-top: 1px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Right Hero Card: Milestone + Live Engine / Quota */
      .milestone-box {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid ${hairline};
        background: ${subCardBg};
      }
      .milestone-info { flex: 1; min-width: 0; }
      .milestone-title { font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
      .ms-badge {
        width: 24px;
        height: 24px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        background: rgba(${accentRgb}, ${dark ? 0.14 : 0.16});
        border: 1px solid rgba(${accentRgb}, 0.36);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.24), 0 0 12px rgba(${accentRgb}, 0.22);
      }
      .ms-tier {
        font-size: 10px;
        font-family: ${monoFont};
        font-weight: 700;
        padding: 1px 6px;
        border-radius: 999px;
        background: ${pillBg};
        border: 1px solid ${hairline};
        color: ${dark ? accent : '#0284c7'};
      }
      .milestone-meta { font-size: 11px; color: ${textMuted}; margin-top: 3px; line-height: 1.45; }

      .engine-strip {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .engine-pill-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 10px;
        border-radius: 10px;
        border: 1px solid ${hairline};
        background: ${subCardBg};
        font-size: 11.5px;
      }
      .engine-pill-l { display: inline-flex; align-items: center; gap: 7px; min-width: 0; color: ${textSub}; }
      .engine-pill-l span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .engine-pill-r { font-family: ${monoFont}; font-weight: 700; color: ${dark ? accent : '#0284c7'}; flex: none; }

      /* Smooth Area Sparkline */
      .spark-wrap { display: flex; flex-direction: column; gap: 6px; }
      .spark-svg { display: block; width: 100%; overflow: visible; }
      .spark-guide { stroke: rgba(${accentRgb}, 0); stroke-width: 1; stroke-dasharray: 2 3; transition: stroke 0.12s ease; }
      .spark-pt:hover .spark-guide { stroke: rgba(${accentRgb}, 0.45); }
      .spark-pt .spark-dot { transition: r 0.12s ease; }
      .spark-pt:hover .spark-dot { r: 5.2; }
      .spark-readout {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        font-size: 11px;
        color: ${textMuted};
        padding-top: 4px;
        border-top: 1px solid ${hairline};
      }

      /* Mini Segmented Toggle */
      .mini-seg {
        display: inline-flex;
        padding: 2px;
        border-radius: 8px;
        border: 1px solid ${hairline};
        background: ${segBg};
        gap: 2px;
      }
      .mini-seg button {
        border: 0;
        background: transparent;
        color: ${textMuted};
        padding: 3px 8px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .mini-seg button.active {
        background: ${accent};
        color: #09131d;
        font-weight: 700;
      }

      /* Model & Ranking Rows (matching Wallpaper Engine's clean capsule rows) */
      .rank-list { display: flex; flex-direction: column; gap: 9px; }
      .rank-item { display: flex; flex-direction: column; gap: 4px; }
      .rank-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
      }
      .rank-name {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        font-weight: 600;
      }
      .rank-name.mono { font-family: ${monoFont}; font-size: 11.5px; }
      .rank-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rank-nums {
        display: inline-flex;
        align-items: baseline;
        gap: 7px;
        flex: none;
        font-family: ${monoFont};
        font-size: 11.5px;
      }
      .rank-accent { color: ${dark ? accent : '#0284c7'}; font-weight: 700; }
      .rank-muted { color: ${textMuted}; font-size: 10.5px; }
      .track { height: 5px; border-radius: 999px; background: ${trackBg}; overflow: hidden; }
      .fill {
        height: 100%;
        border-radius: 999px;
        background: linear-gradient(90deg, ${accent}, #60a5fa);
      }

      /* 20-Week Ice-Accent Activity Matrix */
      .heat-body { display: flex; gap: 9px; align-items: flex-start; }
      .heat-days { display: grid; grid-template-rows: repeat(7, 14px); gap: 4px; padding-top: 19px; font-size: 9.5px; color: ${textMuted}; flex: none; }
      .heat-days span { line-height: 14px; }
      .heat-wrap { flex: 1; min-width: 0; overflow-x: auto; padding-bottom: 2px; }
      .heat-months { display: grid; gap: 4px; height: 15px; margin-bottom: 4px; font-size: 9.5px; color: ${textMuted}; font-family: ${monoFont}; }
      .heat-cols { display: grid; gap: 4px; }
      .heat-col { display: grid; grid-template-rows: repeat(7, 14px); gap: 4px; }
      .h-cell {
        width: 100%;
        min-width: 12px;
        height: 14px;
        border-radius: 3.5px;
        cursor: pointer;
        border: 1px solid transparent;
        transition: transform 0.1s ease, border-color 0.1s ease;
      }
      .h-cell.empty { background: transparent; pointer-events: none; }
      .h-cell.lv0 { background: ${dark ? 'rgba(255,255,255,0.055)' : 'rgba(15,23,42,0.06)'}; }
      .h-cell.lv1 { background: rgba(${accentRgb}, 0.24); }
      .h-cell.lv2 { background: rgba(${accentRgb}, 0.46); }
      .h-cell.lv3 { background: rgba(${accentRgb}, 0.72); }
      .h-cell.lv4 { background: ${accent}; box-shadow: 0 0 8px rgba(${accentRgb}, 0.55); }
      .h-cell:hover { transform: scale(1.2); border-color: ${dark ? '#fff' : '#0f172a'}; }
      .h-cell.sel { border-color: #ffffff; box-shadow: 0 0 0 1.5px ${accent}; }
      .heat-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 11px;
        color: ${textSub};
        padding-top: 8px;
        border-top: 1px solid ${hairline};
      }
      .heat-scale { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; color: ${textMuted}; }
      .heat-scale i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; }

      /* Donut Insights Layout */
      .ring-layout { display: flex; align-items: center; gap: 16px; }
      @media (max-width: 560px) { .ring-layout { flex-direction: column; align-items: flex-start; } }
      .ring-legend { flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .ring-cell {
        padding: 8px 10px;
        border-radius: 10px;
        background: ${subCardBg};
        border: 1px solid ${hairline};
      }
      .ring-cell-top { display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: ${textSub}; }
      .ring-cell-val {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-top: 4px;
        font-size: 13.5px;
        font-weight: 700;
        font-family: ${monoFont};
      }
      .ring-cell-sub { font-size: 10px; color: ${dark ? accent : '#0284c7'}; font-weight: 600; }

      /* Sessions Archive Tab */
      .sess-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .sess-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 220px; }
      .we-input {
        width: 240px;
        max-width: 100%;
        background: ${inputBg};
        border: 1px solid ${borderCol};
        color: ${textMain};
        border-radius: 9px;
        padding: 6px 11px;
        font-size: 12px;
        outline: none;
      }
      .we-input:focus { border-color: ${accent}; }
      .ws-pills { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .ws-pill {
        border: 1px solid ${borderCol};
        background: ${subCardBg};
        color: ${textSub};
        border-radius: 999px;
        padding: 3px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.14s ease;
      }
      .ws-pill:hover { border-color: rgba(${accentRgb}, 0.55); color: ${textMain}; }
      .ws-pill.active {
        border-color: ${accent};
        background: rgba(${accentRgb}, ${dark ? 0.18 : 0.22});
        color: ${dark ? '#ffffff' : '#0f172a'};
      }
      .sess-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
        gap: 10px;
      }
      .sess-card {
        display: flex;
        align-items: center;
        gap: 13px;
        padding: 12px 14px;
        border-radius: 13px;
        border: 1px solid ${borderCol};
        background: ${bCardBg};
        cursor: pointer;
        box-shadow: inset 0 1px 0 ${innerTop};
        transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
      }
      .sess-card:hover {
        transform: translateY(-1px);
        border-color: rgba(${accentRgb}, 0.65);
        background: ${bCardHover};
      }
      .sess-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
      .sess-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .sess-title { font-size: 12.5px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sess-time { font-size: 10.5px; color: ${textMuted}; font-family: ${monoFont}; flex: none; }
      .sess-tags { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .s-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10px;
        font-weight: 600;
        padding: 1px 7px;
        border-radius: 999px;
        background: ${pillBg};
        border: 1px solid ${hairline};
        color: ${textSub};
      }
      .sess-strip {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        font-family: ${monoFont};
        font-size: 11px;
        color: ${textMuted};
      }
      .sess-strip .usd { color: ${dark ? accent : '#0284c7'}; font-weight: 800; font-size: 12px; }
      .sess-strip b { color: ${textMain}; font-weight: 700; }

      .empty-state {
        text-align: center;
        color: ${textMuted};
        padding: 22px 10px;
        font-size: 12px;
      }
      .notice-banner {
        padding: 9px 13px;
        border-radius: 11px;
        border: 1px solid rgba(251, 191, 36, 0.36);
        background: rgba(251, 191, 36, 0.10);
        color: ${dark ? '#fde68a' : '#92400e'};
        font-size: 12px;
      }
    `;
  }

  function createMonitorView(store, callbacks = {}) {
    let navBtn = null;
    let overlayHost = null;
    let isOpen = false;
    let destroyed = false;
    let isLoading = false;
    let loadError = '';
    let expanded = false;

    let activeTab = 'overview'; // 'overview' | 'insights' | 'sessions'
    let period = 'all';         // 'all' | 'month' | 'week' | 'today'
    let chartMode = 'usd';      // 'usd' | 'tokens'
    let heatMode = 'usd';       // 'usd' | 'tokens'
    let selectedDay = '';
    let col3Mode = 'skills';    // 'skills' | 'workspaces'
    let searchQuery = '';
    let workspaceFilter = 'all';
    let sortBy = 'cost';        // 'cost' | 'tokens' | 'recent' | 'context'

    let lastThemeKey = '';
    let lastRenderSig = '';
    let refreshTimer = null;
    let themeObs = null;

    function isLightTheme() {
      return document.documentElement.getAttribute('data-agy-we-theme') === 'light';
    }

    function readThemeTokens() {
      const s = store.getSettings();
      const dark = !isLightTheme();
      const accent = s.accent || '#75e6f5';
      const [ar, ag, ab] = hexToRgbTuple(accent, [117, 230, 245]);
      const glassHex = dark ? (s.glassColorDark || '#0a1622') : (s.glassColorLight || '#ffffff');
      const [gr, gg, gb] = hexToRgbTuple(glassHex, dark ? [10, 22, 34] : [255, 255, 255]);
      const blurPx = Math.max(8, Math.min(40, Math.round(Number(s.blur) || 9)));
      const glassEnabled = s.glassEnabled !== false;

      // Inherit Wallpaper Engine's active typography if configured
      let uiFont = 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif';
      let monoFont = 'ui-monospace, "Cascadia Code", Consolas, monospace';
      try {
        const rootCs = getComputedStyle(document.documentElement);
        const bodyCs = document.body ? getComputedStyle(document.body) : null;
        if (s.fontCustom && s.uiFontFamily && bodyCs && bodyCs.fontFamily) {
          uiFont = bodyCs.fontFamily;
        }
        const customMono = rootCs.getPropertyValue('--agy-we-mono-font').trim();
        if (customMono) monoFont = customMono;
      } catch {}

      return {
        dark,
        accent,
        accentRgb: `${ar}, ${ag}, ${ab}`,
        glassRgb: `${gr}, ${gg}, ${gb}`,
        blurPx,
        glassEnabled,
        expanded,
        uiFont,
        monoFont,
        textMain: dark ? '#f1f5f9' : '#0f172a',
        textSub: dark ? '#cbd5e1' : '#334155',
        textMuted: dark ? '#94a3b8' : '#64748b',
        borderCol: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.12)',
        hairline: dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.08)',
        innerTop: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.78)',
        trackBg: dark ? 'rgba(255, 255, 255, 0.085)' : 'rgba(15, 23, 42, 0.08)',
        subCardBg: dark ? 'rgba(255, 255, 255, 0.035)' : 'rgba(255, 255, 255, 0.56)',
      };
    }

    function findSpaRouterNavigate() {
      // Traverse React Fiber tree from root/sidebar to find native SPA router.navigate / navigator.push
      const roots = [
        document.querySelector('[data-testid="sidebar-split"]'),
        document.querySelector('a[href*="/c/"]'),
        document.getElementById('root'),
        document.getElementById('app'),
        document.body && document.body.firstElementChild,
      ].filter(Boolean);

      const visited = new Set();
      for (const el of roots) {
        const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactContainer$'));
        if (!fk) continue;
        const start = el[fk];
        if (!start) continue;

        // Walk up first to find top-level RouterProvider / Context.Provider, then shallow BFS down
        let top = start;
        let upSteps = 0;
        while (top && top.return && upSteps < 40) {
          top = top.return;
          upSteps++;
        }

        const queue = [top || start];
        let scanned = 0;
        while (queue.length && scanned < 260) {
          const node = queue.shift();
          if (!node || visited.has(node)) continue;
          visited.add(node);
          scanned++;

          const val = node.memoizedProps && node.memoizedProps.value;
          if (val && typeof val === 'object') {
            // React Router DataRouter: value.router.navigate(to)
            if (val.router && typeof val.router.navigate === 'function') {
              return (to) => val.router.navigate(to);
            }
            // React Router NavigationContext: value.navigator.push(to)
            if (val.navigator && typeof val.navigator.push === 'function') {
              return (to) => val.navigator.push(to);
            }
            // TanStack Router: value.navigate({ to })
            if (typeof val.navigate === 'function' && (val.history || val.state || val.routeTree)) {
              return (to) => {
                try {
                  return val.navigate({ to });
                } catch {
                  return val.navigate(to);
                }
              };
            }
          }
          if (node.child) queue.push(node.child);
          if (node.sibling) queue.push(node.sibling);
        }
      }
      return null;
    }

    function openConversationById(convId) {
      if (!convId) return;
      close();
      if (location.pathname.includes(convId)) return;

      // 1. Prefer clicking an existing native sidebar link/button (preserves exact ?project= & SPA state)
      try {
        const safeId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(convId) : convId;
        const link =
          document.querySelector(`a[href*="${safeId}"]`) ||
          document.querySelector(`[data-conversation-id="${safeId}"]`);
        if (link && typeof link.click === 'function') {
          link.click();
          return;
        }
      } catch {}

      // Build SPA target path without ever triggering a full page reload (which drops Electron auth #t= token!)
      const targetPath = `/c/${encodeURIComponent(convId)}`;

      // 2. Try invoking the host SPA Router's native navigate() via React Fiber
      try {
        const spaNav = findSpaRouterNavigate();
        if (spaNav) {
          spaNav(targetPath);
          return;
        }
      } catch {}

      // 3. Fallback: zero-reload History API + PopStateEvent (preserves hash auth token & live wallpaper)
      try {
        const hash = window.location.hash || '';
        window.history.pushState(window.history.state, '', `${targetPath}${hash}`);
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
      } catch {}
    }

    function updateNavVisual() {
      if (!navBtn) return;
      const s = store.getSettings();
      const theme = readThemeTokens();
      const dash = store.getMonitorDashboard();
      const allUsd = dash?.totals?.all?.costUsd;
      const badge = navBtn.querySelector('.agy-we-mon-badge');
      if (badge) {
        const showBadge = s.monitorNavBadge !== false && typeof allUsd === 'number' && allUsd > 0;
        badge.textContent = showBadge ? fmtUsd(allUsd) : '';
        badge.style.display = showBadge ? 'inline-flex' : 'none';
        badge.style.background = `rgba(${theme.accentRgb}, ${theme.dark ? 0.16 : 0.18})`;
        badge.style.color = theme.dark ? theme.accent : '#0369a1';
        badge.style.border = `1px solid rgba(${theme.accentRgb}, 0.34)`;
      }
      if (isOpen) {
        navBtn.style.background = `rgba(${theme.accentRgb}, ${theme.dark ? 0.18 : 0.15})`;
        navBtn.style.color = theme.dark ? '#f8fafc' : '#0f172a';
        navBtn.style.boxShadow = `inset 0 1px 0 rgba(255,255,255,${theme.dark ? 0.20 : 0.85}), 0 4px 12px rgba(${theme.accentRgb}, 0.18)`;
      } else {
        navBtn.style.background = '';
        navBtn.style.color = '';
        navBtn.style.boxShadow = '';
      }
    }

    function mountOverlayContainer() {
      if (!document.body) return false;
      let firstMount = false;
      if (!overlayHost || !overlayHost.isConnected || overlayHost.parentElement !== document.body) {
        if (overlayHost) {
          try { overlayHost.remove(); } catch {}
        }
        overlayHost = document.createElement('div');
        overlayHost.id = 'agy-we-monitor-overlay';
        overlayHost.setAttribute('data-agy-zh-skip', 'true');
        overlayHost.style.cssText = 'position:fixed;inset:0;z-index:2147483635;pointer-events:auto;';
        overlayHost.attachShadow({ mode: 'open' });
        document.body.appendChild(overlayHost);
        lastThemeKey = '';
        lastRenderSig = '';
        firstMount = true;
      }
      return firstMount;
    }

    function renderOverlay(force = false) {
      if (!isOpen || destroyed) return;
      const firstMount = mountOverlayContainer();
      if (!overlayHost || !overlayHost.shadowRoot) return;

      const shadow = overlayHost.shadowRoot;
      if (!force && !firstMount && shadow.activeElement && shadow.activeElement.id === 'monSearch') {
        return;
      }

      const theme = readThemeTokens();
      const dash = store.getMonitorDashboard();
      const rt = store.getTelemetry();
      const s = store.getSettings();
      const wp = store.getActiveWallpaper();
      const upd = store.getUpdateState();
      const quotas = Array.isArray(dash?.quotas) ? dash.quotas : [];

      const themeKey = `${theme.dark ? 'd' : 'l'}:${theme.accent}:${theme.glassRgb}:${theme.blurPx}:${theme.glassEnabled ? 1 : 0}:${expanded ? 1 : 0}`;
      const nextSig = JSON.stringify([
        themeKey, activeTab, period, chartMode, heatMode, col3Mode, workspaceFilter, sortBy,
        dash?.updatedAt || 0, dash?.totals?.[period]?.tokens || 0, quotas.length,
        isLoading ? 1 : 0, loadError,
        wp ? wp.id : '', rt.wallpaperFps || 0, rt.uiFps || 0, s.paused ? 1 : 0,
        upd ? `${upd.status}:${upd.latestVersion}:${upd.hasUpdate ? 1 : 0}` : '',
      ]);
      if (!force && !firstMount && nextSig === lastRenderSig) return;
      lastRenderSig = nextSig;

      let styleEl = shadow.getElementById('agy-we-mon-style');
      let backdropEl = shadow.getElementById('agy-we-mon-backdrop');
      let winEl = shadow.getElementById('agy-we-mon-window');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'agy-we-mon-style';
        shadow.appendChild(styleEl);
      }
      if (lastThemeKey !== themeKey) {
        lastThemeKey = themeKey;
        styleEl.textContent = buildMonitorCss(theme);
      }
      if (!backdropEl) {
        backdropEl = document.createElement('div');
        backdropEl.id = 'agy-we-mon-backdrop';
        backdropEl.className = 'backdrop';
        backdropEl.addEventListener('click', (ev) => {
          if (ev.target === backdropEl) close();
        });
        winEl = document.createElement('div');
        winEl.id = 'agy-we-mon-window';
        winEl.className = 'window entering';
        winEl.setAttribute('role', 'dialog');
        winEl.setAttribute('aria-modal', 'true');
        winEl.setAttribute('aria-label', 'Antigravity 壁纸引擎 · 算力与用量监控台');
        winEl.addEventListener('animationend', () => winEl.classList.remove('entering'), { once: true });
        backdropEl.appendChild(winEl);
        shadow.appendChild(backdropEl);
      }

      const totals = dash?.totals || {};
      const b = totals[period] || totals.all || {
        tokens: 0, requests: 0, cached: 0, uncached: 0, output: 0, think: 0, reply: 0,
        costUsd: 0, savedUsd: 0, inputUsd: 0, cachedUsd: 0, outputUsd: 0, avgSpeed: null,
        toolCalls: 0, turns: 0, sessions: 0,
        timings: { waitSec: 0, thinkSec: 0, replySec: 0, toolSec: 0, totalSec: 0 },
        byModel: [], topTools: [], topCommands: [], topSkills: [],
      };
      const heatmap = Array.isArray(dash?.heatmap) ? dash.heatmap : [];
      const trend = buildTrendSeries(period, dash);
      const byModel = Array.isArray(b.byModel) && b.byModel.length
        ? b.byModel
        : (Array.isArray(dash?.byModel) ? dash.byModel : []);
      const topTools = Array.isArray(b.topTools) ? b.topTools : [];
      const topCommands = Array.isArray(b.topCommands) ? b.topCommands : [];
      const topSkills = Array.isArray(b.topSkills) ? b.topSkills : [];
      const byWorkspace = Array.isArray(dash?.byWorkspace) ? dash.byWorkspace : [];
      const allConvs = Array.isArray(dash?.conversations)
        ? dash.conversations
        : (Array.isArray(dash?.topConversations) ? dash.topConversations : []);
      const timings = b.timings || { waitSec: 0, thinkSec: 0, replySec: 0, toolSec: 0, totalSec: 0 };
      const achievement = dash?.achievement || null;

      const inputTotal = b.cached + b.uncached;
      const cacheHitPct = inputTotal > 0 ? ((b.cached / inputTotal) * 100).toFixed(1) : '0.0';
      const periodLabel = { all: '全部累计', month: '近 30 天', week: '近 7 天', today: '今日' }[period] || '全部累计';
      const avgCostPerConv = b.sessions > 0 ? b.costUsd / b.sessions : 0;

      const totalTokComp = Math.max(1, b.cached + b.uncached + b.think + b.reply);
      const tokenSegs = [
        { label: '缓存读取', value: b.cached, pct: (b.cached / totalTokComp) * 100, main: fmtTok(b.cached), extra: fmtUsd(b.cachedUsd), color: theme.accent },
        { label: '未缓存输入', value: b.uncached, pct: (b.uncached / totalTokComp) * 100, main: fmtTok(b.uncached), extra: fmtUsd(b.inputUsd), color: '#60a5fa' },
        { label: '深度思考', value: b.think, pct: (b.think / totalTokComp) * 100, main: fmtTok(b.think), extra: '含于输出', color: '#a78bfa' },
        { label: '回复输出', value: b.reply, pct: (b.reply / totalTokComp) * 100, main: fmtTok(b.reply), extra: fmtUsd(b.outputUsd), color: '#34d399' },
      ];
      const totalTimeSec = Math.max(0.01, timings.totalSec || (timings.waitSec + timings.thinkSec + timings.replySec + timings.toolSec));
      const timeSegs = [
        { label: '工具执行', value: timings.toolSec, pct: (timings.toolSec / totalTimeSec) * 100, main: fmtDur(timings.toolSec), extra: `${b.toolCalls} 次`, color: '#fbbf24' },
        { label: '模型等待', value: timings.waitSec, pct: (timings.waitSec / totalTimeSec) * 100, main: fmtDur(timings.waitSec), extra: `${b.requests} 次`, color: '#60a5fa' },
        { label: '模型回复', value: timings.replySec, pct: (timings.replySec / totalTimeSec) * 100, main: fmtDur(timings.replySec), extra: b.avgSpeed ? `${b.avgSpeed} t/s` : '', color: '#34d399' },
        { label: '模型思考', value: timings.thinkSec, pct: (timings.thinkSec / totalTimeSec) * 100, main: fmtDur(timings.thinkSec), extra: fmtTok(b.think), color: '#a78bfa' },
      ];

      let noticeHtml = '';
      if (loadError) {
        noticeHtml = `<div class="notice-banner">读取本地统计数据失败：${escHtml(loadError)}</div>`;
      } else if (dash && dash.sqliteAvailable === false) {
        noticeHtml = `<div class="notice-banner">当前运行环境未启用内置 SQLite 读取模块（${escHtml(dash.sqliteError || 'node:sqlite unavailable')}），无法解析本地会话数据库。</div>`;
      }

      let bodyHtml = '';

      if (activeTab === 'overview') {
        const maxModelUsd = Math.max(0.0001, ...byModel.map((m) => m.costUsd));
        const totalModelUsd = Math.max(0.0001, byModel.reduce((a, m) => a + m.costUsd, 0));

        const padLead = heatmap.length ? heatmap[0].dow : 0;
        const heatCells = [...Array.from({ length: padLead }, () => null), ...heatmap];
        const weeks = [];
        for (let i = 0; i < heatCells.length; i += 7) weeks.push(heatCells.slice(i, i + 7));
        const maxHeat = Math.max(0.0001, ...heatmap.map((d) => (heatMode === 'usd' ? d.costUsd : d.tokens)));
        const defaultDay = [...heatmap].reverse().find((d) => d.tokens > 0) || heatmap[heatmap.length - 1] || null;
        const activeDayObj = heatmap.find((d) => d.date === selectedDay) || defaultDay;
        if (activeDayObj && !selectedDay) selectedDay = activeDayObj.date;

        const monthMarks = [];
        let lastMo = '';
        weeks.forEach((wk) => {
          const firstReal = wk.find(Boolean);
          const mo = firstReal ? `${firstReal.date.slice(5, 7)}月` : '';
          monthMarks.push(mo && mo !== lastMo ? ((lastMo = mo), mo) : '');
        });

        const qGroups = collectQuotaWindows(quotas);
        const wpTypeLabel = wp ? ({ scene: 'Scene WebGL', video: 'Video', web: 'Web', image: 'Image' }[wp.type] || wp.type) : '未启用壁纸';
        const wpTitle = wp ? (wp.title || wp.id) : '纯色液态玻璃模式';
        const wpStatus = s.enabled && wp ? (s.paused || rt.pausedEffective ? '已暂停' : (rt.wallpaperFps ? `${rt.wallpaperFps} FPS` : '运行中')) : '待机';

        bodyHtml = `
          <div class="bento-row-hero">
            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">TOTAL CONSUMPTION · ${escHtml(periodLabel)}</div>
                  <h2 class="card-title">算力消耗与等效费用</h2>
                </div>
                <span class="pill-mono">缓存命中 <b>${cacheHitPct}%</b></span>
              </div>
              <div class="hero-main">
                <div class="hero-num">${fmtTok(b.tokens)} <span style="font-size:13px;font-weight:600;color:${theme.textMuted}">Tokens</span></div>
                <div>
                  <span class="hero-usd">${fmtUsd(b.costUsd)}</span>
                  <span class="hero-cny">≈ ${fmtCny(b.costUsd)}</span>
                </div>
              </div>
              <div class="ratio-bar" title="Token 构成比例">
                ${tokenSegs.map((seg) => seg.pct > 0.2 ? `<div class="ratio-seg" style="width:${seg.pct.toFixed(2)}%;background:${seg.color}"></div>` : '').join('')}
              </div>
              <div class="ratio-legend">
                ${tokenSegs.map((seg) => `<span><i class="dot" style="background:${seg.color}"></i>${seg.label} <b>${seg.main}</b></span>`).join('')}
              </div>
              <div class="mini-stat-grid">
                <div class="mini-stat">
                  <div class="mini-stat-k">缓存节省</div>
                  <div class="mini-stat-v">${fmtUsd(b.savedUsd)}</div>
                  <div class="mini-stat-s">省 ${fmtCny(b.savedUsd)}</div>
                </div>
                <div class="mini-stat">
                  <div class="mini-stat-k">工具 / 模型调用</div>
                  <div class="mini-stat-v">${b.toolCalls.toLocaleString('en-US')}</div>
                  <div class="mini-stat-s">${b.requests.toLocaleString('en-US')} 次生成</div>
                </div>
                <div class="mini-stat">
                  <div class="mini-stat-k">活跃时长</div>
                  <div class="mini-stat-v">${fmtDur(timings.totalSec)}</div>
                  <div class="mini-stat-s">${b.avgSpeed ? `${b.avgSpeed} tok/s` : '均值待测'}</div>
                </div>
                <div class="mini-stat">
                  <div class="mini-stat-k">会话 / 轮次</div>
                  <div class="mini-stat-v">${b.sessions} <span style="font-size:11px;font-weight:500;color:${theme.textMuted}">/ ${b.turns}轮</span></div>
                  <div class="mini-stat-s">均 ${fmtUsd(avgCostPerConv)}</div>
                </div>
              </div>
            </div>

            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">MILESTONE & ENGINE</div>
                  <h2 class="card-title">算力里程碑与实时态</h2>
                </div>
                <span class="pill-mono">${achievement ? `${achievement.progressPct}%` : '—'}</span>
              </div>
              ${achievement ? `
                <div class="milestone-box">
                  ${buildMiniProgressRing(achievement.progressPct, `${achievement.progressPct}%`, '进阶', theme.accent, theme.trackBg, theme.textMain, theme.textMuted, 54)}
                  <div class="milestone-info">
                    <div class="milestone-title">
                      ${buildMilestoneBadgeSvg(achievement.code, theme)}
                      <span>${escHtml(achievement.title)}</span>
                      ${achievement.tier ? `<span class="ms-tier">LV.${achievement.tier}</span>` : ''}
                    </div>
                    <div class="milestone-meta">约等价 ${achievement.booksEquivalent} 本书 · ${achievement.codeLinesEquivalent.toLocaleString('en-US')} 行代码<br/>下阶目标 ${fmtTok(achievement.nextAt)} Tokens</div>
                  </div>
                </div>
              ` : ''}
              <div class="engine-strip">
                ${qGroups.length ? qGroups.slice(0, 2).map((g) => g.windows.slice(0, 2).map((w) => {
                  const rst = fmtResetTime(w.resetTime) || (w.pct >= 100 ? '满额' : '');
                  return `
                    <div class="engine-pill-row">
                      <div class="engine-pill-l"><i class="dot" style="background:${w.pct <= 20 ? '#fb7185' : w.pct <= 50 ? '#fbbf24' : theme.accent}"></i><span>${escHtml(g.name)} · ${escHtml(w.label)}</span></div>
                      <span class="engine-pill-r">${w.pct}%${rst ? ` · ${escHtml(rst)}` : ''}</span>
                    </div>
                  `;
                }).join('')).join('') : `
                  <div class="engine-pill-row">
                    <div class="engine-pill-l"><i class="dot" style="background:${theme.accent}"></i><span>${escHtml(wpTitle)}</span></div>
                    <span class="engine-pill-r">${escHtml(wpStatus)}</span>
                  </div>
                  <div class="engine-pill-row">
                    <div class="engine-pill-l"><i class="dot" style="background:#60a5fa"></i><span>渲染层 · ${escHtml(wpTypeLabel)}</span></div>
                    <span class="engine-pill-r">UI ${rt.uiFps || 60} FPS</span>
                  </div>
                  <div class="engine-pill-row">
                    <div class="engine-pill-l"><i class="dot" style="background:#34d399"></i><span>纯本地 SQLite 只读 · 零 Agent Token 开销</span></div>
                    <span class="engine-pill-r">0 tok</span>
                  </div>
                `}
              </div>
            </div>
          </div>

          <div class="bento-row-2">
            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">${escHtml(trend.eyebrow)}</div>
                  <h2 class="card-title">${escHtml(trend.titlePrefix)}（${chartMode === 'usd' ? '美元' : 'Token'}）</h2>
                </div>
                <div class="mini-seg" id="monChartMode">
                  <button type="button" data-m="usd" class="${chartMode === 'usd' ? 'active' : ''}">$ 美元</button>
                  <button type="button" data-m="tokens" class="${chartMode === 'tokens' ? 'active' : ''}">Token</button>
                </div>
              </div>
              ${buildSmoothAreaChart(trend, chartMode, theme)}
            </div>

            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">MODEL MIX</div>
                  <h2 class="card-title">模型费用分布</h2>
                </div>
                <span class="pill-mono">${fmtUsd(b.costUsd)}</span>
              </div>
              <div class="rank-list">
                ${byModel.length ? byModel.slice(0, 5).map((m) => {
                  const pct = Math.round((m.costUsd / totalModelUsd) * 100);
                  const barW = Math.max(4, Math.round((m.costUsd / maxModelUsd) * 100));
                  const dotCol = modelDotColor(m.model, theme.accent);
                  return `<div class="rank-item">
                    <div class="rank-top">
                      <div class="rank-name"><i class="dot" style="background:${dotCol}"></i><span>${escHtml(m.model)}</span></div>
                      <div class="rank-nums"><span class="rank-accent">${fmtUsd(m.costUsd)}</span><span class="rank-muted">${fmtTok(m.tokens)} · ${pct}%</span></div>
                    </div>
                    <div class="track"><div class="fill" style="width:${barW}%;background:linear-gradient(90deg,${dotCol},${theme.accent})"></div></div>
                    <div style="display:flex;justify-content:space-between;font-size:10px;color:${theme.textMuted};font-family:${theme.monoFont}">
                      <span>${m.requests} 次 · 缓存省 ${fmtUsd(m.savedUsd)}</span>
                      <span>$${m.inPerM}/$${m.cachedPerM}/$${m.outPerM} /1M</span>
                    </div>
                  </div>`;
                }).join('') : '<div class="empty-state">该时段暂无模型调用记录</div>'}
              </div>
            </div>
          </div>

          <div class="bento-card">
            <div class="bento-hdr">
              <div>
                <div class="eyebrow">ACTIVITY MATRIX · 20 WEEKS</div>
                <h2 class="card-title">活跃度矩阵</h2>
              </div>
              <div class="mini-seg" id="monHeatMode">
                <button type="button" data-h="usd" class="${heatMode === 'usd' ? 'active' : ''}">$ 美元</button>
                <button type="button" data-h="tokens" class="${heatMode === 'tokens' ? 'active' : ''}">Token</button>
              </div>
            </div>
            <div class="heat-body">
              <div class="heat-days">
                <span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span>
              </div>
              <div class="heat-wrap">
                <div class="heat-months" style="grid-template-columns:repeat(${Math.max(1, weeks.length)}, minmax(12px, 1fr));">
                  ${monthMarks.map((m) => `<span>${m}</span>`).join('')}
                </div>
                <div class="heat-cols" style="grid-template-columns:repeat(${Math.max(1, weeks.length)}, minmax(12px, 1fr));">
                  ${weeks.map((wk) => `<div class="heat-col">${wk.map((d) => {
                    if (!d) return '<div class="h-cell empty"></div>';
                    const v = heatMode === 'usd' ? d.costUsd : d.tokens;
                    const lv = v <= 0 ? 0 : v <= maxHeat * 0.25 ? 1 : v <= maxHeat * 0.5 ? 2 : v <= maxHeat * 0.78 ? 3 : 4;
                    const sel = d.date === selectedDay ? ' sel' : '';
                    const tip = `${d.date} · 美元 ${fmtUsd(d.costUsd)} · Token ${fmtTok(d.tokens)} · ${d.requests} 次`;
                    return `<div class="h-cell lv${lv}${sel}" data-day="${d.date}" title="${escHtml(tip)}"></div>`;
                  }).join('')}</div>`).join('')}
                </div>
              </div>
            </div>
            <div class="heat-foot">
              <span id="monHeatInfo">${activeDayObj
                ? `<span class="pill-mono"><b>${activeDayObj.date}</b></span> 美元 <b>${fmtUsd(activeDayObj.costUsd)}</b> · Token <b>${fmtTok(activeDayObj.tokens)}</b> · ${activeDayObj.requests} 次调用 · ${activeDayObj.sessions} 个会话`
                : '暂无活跃记录'}</span>
              <span class="heat-scale">
                少
                <i style="background:${theme.dark ? 'rgba(255,255,255,0.055)' : 'rgba(15,23,42,0.06)'}"></i>
                <i style="background:rgba(${theme.accentRgb}, 0.24)"></i>
                <i style="background:rgba(${theme.accentRgb}, 0.46)"></i>
                <i style="background:rgba(${theme.accentRgb}, 0.72)"></i>
                <i style="background:${theme.accent}"></i>
                多
              </span>
            </div>
          </div>
        `;
      } else if (activeTab === 'insights') {
        const palette = [theme.accent, '#60a5fa', '#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#2dd4bf', '#38bdf8', '#fb7185', '#94a3b8'];
        const maxTool = Math.max(1, ...topTools.map((t) => t.count));
        const maxCmd = Math.max(1, ...topCommands.map((c) => c.count));
        const maxSkill = Math.max(1, ...topSkills.map((sk) => sk.count));
        const maxWs = Math.max(0.0001, ...byWorkspace.map((w) => w.costUsd));

        const renderRingCard = (eyebrow, title, meta, segs, centerTop, centerSub) => `
          <div class="bento-card">
            <div class="bento-hdr">
              <div>
                <div class="eyebrow">${eyebrow}</div>
                <h2 class="card-title">${title}</h2>
              </div>
              <span class="pill-mono">${meta}</span>
            </div>
            <div class="ring-layout">
              ${buildThinRingSvg(segs, centerTop, centerSub, theme.trackBg, theme.textMain, theme.textMuted, 124)}
              <div class="ring-legend">
                ${segs.map((seg) => `
                  <div class="ring-cell">
                    <div class="ring-cell-top">
                      <span style="display:inline-flex;align-items:center;gap:5px;font-weight:600"><i class="dot" style="background:${seg.color}"></i>${seg.label}</span>
                      <span>${seg.pct.toFixed(1)}%</span>
                    </div>
                    <div class="ring-cell-val"><span>${seg.main}</span><span class="ring-cell-sub">${seg.extra}</span></div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        `;

        bodyHtml = `
          <div class="bento-row-eq">
            ${renderRingCard('TOKEN BREAKDOWN', `Token 结构（${periodLabel}）`, `${fmtTok(b.tokens)} · ${fmtUsd(b.costUsd)}`, tokenSegs, fmtTok(b.tokens), '总 Token')}
            ${renderRingCard('LATENCY & DURATION', `耗时分布（${periodLabel}）`, b.avgSpeed ? `${b.avgSpeed} tok/s` : '—', timeSegs, fmtDur(timings.totalSec), '活跃时长')}
          </div>

          <div class="bento-row-3">
            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">TOP TOOLS</div>
                  <h2 class="card-title">工具调用排行</h2>
                </div>
                <span class="pill-mono">${b.toolCalls.toLocaleString('en-US')} 次</span>
              </div>
              <div class="rank-list">
                ${topTools.length ? topTools.map((t, i) => `
                  <div class="rank-item">
                    <div class="rank-top">
                      <div class="rank-name mono"><i class="dot" style="background:${palette[i % palette.length]}"></i><span>${escHtml(t.name)}</span></div>
                      <div class="rank-nums"><span class="rank-muted">${t.durationSec > 0 ? fmtDur(t.durationSec) : ''}</span><span class="rank-accent">×${t.count}</span></div>
                    </div>
                    <div class="track"><div class="fill" style="width:${Math.max(5, Math.round((t.count / maxTool) * 100))}%;background:${palette[i % palette.length]}"></div></div>
                  </div>
                `).join('') : '<div class="empty-state">该时段暂无工具调用</div>'}
              </div>
            </div>

            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">TOP COMMANDS</div>
                  <h2 class="card-title">终端命令排行</h2>
                </div>
                <span class="pill-mono">${topCommands.reduce((a, c) => a + c.count, 0)} 次</span>
              </div>
              <div class="rank-list">
                ${topCommands.length ? topCommands.map((c, i) => `
                  <div class="rank-item">
                    <div class="rank-top">
                      <div class="rank-name mono"><i class="dot" style="background:${palette[(i + 2) % palette.length]}"></i><span>${escHtml(c.name)}</span></div>
                      <div class="rank-nums"><span class="rank-accent">×${c.count}</span></div>
                    </div>
                    <div class="track"><div class="fill" style="width:${Math.max(5, Math.round((c.count / maxCmd) * 100))}%;background:${palette[(i + 2) % palette.length]}"></div></div>
                  </div>
                `).join('') : '<div class="empty-state">该时段暂无终端命令</div>'}
              </div>
            </div>

            <div class="bento-card">
              <div class="bento-hdr">
                <div>
                  <div class="eyebrow">${col3Mode === 'skills' ? 'SKILLS' : 'WORKSPACES'}</div>
                  <h2 class="card-title">${col3Mode === 'skills' ? '技能调用' : '项目分布'}</h2>
                </div>
                <div class="mini-seg" id="monCol3Mode">
                  <button type="button" data-c3="skills" class="${col3Mode === 'skills' ? 'active' : ''}">技能</button>
                  <button type="button" data-c3="workspaces" class="${col3Mode === 'workspaces' ? 'active' : ''}">项目</button>
                </div>
              </div>
              <div class="rank-list">
                ${col3Mode === 'skills'
                  ? (topSkills.length ? topSkills.map((sk, i) => `
                    <div class="rank-item">
                      <div class="rank-top">
                        <div class="rank-name mono"><i class="dot" style="background:${palette[(i + 4) % palette.length]}"></i><span>${escHtml(sk.name)}</span></div>
                        <div class="rank-nums"><span class="rank-muted">${sk.lastUsedMs ? fmtRelTime(sk.lastUsedMs) : ''}</span><span class="rank-accent">×${sk.count}</span></div>
                      </div>
                      <div class="track"><div class="fill" style="width:${Math.max(6, Math.round((sk.count / maxSkill) * 100))}%;background:${palette[(i + 4) % palette.length]}"></div></div>
                    </div>
                  `).join('') : '<div class="empty-state">该时段暂无技能加载</div>')
                  : (byWorkspace.length ? byWorkspace.slice(0, 8).map((w, i) => `
                    <div class="rank-item">
                      <div class="rank-top">
                        <div class="rank-name"><i class="dot" style="background:${palette[i % palette.length]}"></i><span>${escHtml(w.name)}</span></div>
                        <div class="rank-nums"><span class="rank-muted">${w.sessions} 会话</span><span class="rank-accent">${fmtUsd(w.costUsd)}</span></div>
                      </div>
                      <div class="track"><div class="fill" style="width:${Math.max(5, Math.round((w.costUsd / maxWs) * 100))}%"></div></div>
                    </div>
                  `).join('') : '<div class="empty-state">暂无项目统计</div>')}
              </div>
            </div>
          </div>
        `;
      } else {
        const wsChips = byWorkspace.slice(0, 6);
        bodyHtml = `
          <div class="sess-bar">
            <div class="sess-left">
              <input id="monSearch" class="we-input" type="text" placeholder="搜索会话标题、项目或模型..." value="${escHtml(searchQuery)}" />
              <div class="ws-pills" id="monWsPills">
                <button type="button" data-ws="all" class="ws-pill ${workspaceFilter === 'all' ? 'active' : ''}">全部 ${allConvs.length}</button>
                ${wsChips.map((w) => `<button type="button" data-ws="${escHtml(w.name)}" class="ws-pill ${workspaceFilter === w.name ? 'active' : ''}">${escHtml(w.name)} ${w.sessions}</button>`).join('')}
              </div>
            </div>
            <div class="we-seg" id="monSort">
              <button type="button" data-s="cost" class="${sortBy === 'cost' ? 'active' : ''}">按美元</button>
              <button type="button" data-s="tokens" class="${sortBy === 'tokens' ? 'active' : ''}">按 Token</button>
              <button type="button" data-s="recent" class="${sortBy === 'recent' ? 'active' : ''}">最近</button>
              <button type="button" data-s="context" class="${sortBy === 'context' ? 'active' : ''}">上下文</button>
            </div>
          </div>
          <div class="sess-grid" id="monSessGrid"></div>
        `;
      }

      winEl.innerHTML = `
        <div class="win-hdr">
          <div class="win-title-wrap">
            <span class="glow-dot"></span>
            <span class="win-title">算力监控台</span>
            <span class="win-count">${dash?.scannedConversations || 0} 会话</span>
          </div>
          <span class="win-sub">纯本地 SQLite 只读解析 · 液态玻璃 Bento 视图</span>
          <div class="hdr-actions">
            ${upd && upd.hasUpdate ? `<button type="button" class="we-btn primary" id="monUpdate" title="发现 GitHub 新版本 v${escHtml(upd.latestVersion)}，点击一键热更新">${upd.status === 'updating' ? '热更新中...' : `⬆ 更新 v${escHtml(upd.latestVersion)}`}</button>` : ''}
            <button type="button" class="we-btn" id="monRefresh">${isLoading ? '刷新中...' : '↻ 刷新'}</button>
            <button type="button" class="we-btn" id="monExpand" title="切换宽屏 / 居中浮窗">${expanded ? '⤡ 浮窗' : '⤢ 宽屏'}</button>
            <button type="button" class="we-btn" id="monClose" title="关闭 (Esc)">✕</button>
          </div>
        </div>
        <div class="win-nav-bar">
          <div class="we-tabs" id="monTabs">
            <button type="button" class="we-tab ${activeTab === 'overview' ? 'active' : ''}" data-t="overview">概览</button>
            <button type="button" class="we-tab ${activeTab === 'insights' ? 'active' : ''}" data-t="insights">算力洞察</button>
            <button type="button" class="we-tab ${activeTab === 'sessions' ? 'active' : ''}" data-t="sessions">会话档案 <span class="tab-badge">${allConvs.length}</span></button>
          </div>
          <div class="we-seg" id="monPeriods" style="${activeTab === 'sessions' ? 'opacity:0.42;pointer-events:none;' : ''}">
            <button type="button" data-p="today" class="${period === 'today' ? 'active' : ''}">今日</button>
            <button type="button" data-p="week" class="${period === 'week' ? 'active' : ''}">7天</button>
            <button type="button" data-p="month" class="${period === 'month' ? 'active' : ''}">30天</button>
            <button type="button" data-p="all" class="${period === 'all' ? 'active' : ''}">全部</button>
          </div>
        </div>
        <div class="win-body">
          ${noticeHtml}
          ${bodyHtml}
        </div>
      `;

      // Bind Topbar & Navigation
      winEl.querySelectorAll('#monTabs button').forEach((btn) => {
        btn.onclick = () => {
          if (activeTab === btn.dataset.t) return;
          activeTab = btn.dataset.t;
          renderOverlay(true);
        };
      });
      winEl.querySelectorAll('#monPeriods button').forEach((btn) => {
        btn.onclick = () => {
          if (period === btn.dataset.p) return;
          period = btn.dataset.p;
          renderOverlay(true);
        };
      });
      const updBtn = winEl.querySelector('#monUpdate');
      if (updBtn) {
        updBtn.onclick = () => {
          store.installUpdate().catch(() => {});
        };
      }
      const refreshBtn = winEl.querySelector('#monRefresh');
      if (refreshBtn) refreshBtn.onclick = () => refreshDashboard(true);
      const expandBtn = winEl.querySelector('#monExpand');
      if (expandBtn) {
        expandBtn.onclick = () => {
          expanded = !expanded;
          renderOverlay(true);
        };
      }
      const closeBtn = winEl.querySelector('#monClose');
      if (closeBtn) closeBtn.onclick = close;

      // Bind Overview Controls
      winEl.querySelectorAll('#monChartMode button').forEach((btn) => {
        btn.onclick = () => {
          if (chartMode === btn.dataset.m) return;
          chartMode = btn.dataset.m;
          renderOverlay(true);
        };
      });
      const sparkReadout = winEl.querySelector('#monSparkReadout');
      if (sparkReadout && trend.items.length) {
        const defaultHtml = sparkReadout.innerHTML;
        winEl.querySelectorAll('.spark-pt[data-day-idx]').forEach((g) => {
          const idx = Number(g.dataset.dayIdx);
          const item = trend.items[idx];
          if (!item) return;
          g.addEventListener('mouseenter', () => {
            sparkReadout.innerHTML = `<span><b>${escHtml(item.fullLabel)}</b> · ${item.requests} 次调用 · ${item.sessions} 个会话</span><span class="pill-mono"><b>${fmtUsd(item.costUsd)}</b> · ${fmtTok(item.tokens)}</span>`;
          });
          g.addEventListener('mouseleave', () => {
            sparkReadout.innerHTML = defaultHtml;
          });
        });
      }

      winEl.querySelectorAll('#monHeatMode button').forEach((btn) => {
        btn.onclick = () => {
          if (heatMode === btn.dataset.h) return;
          heatMode = btn.dataset.h;
          renderOverlay(true);
        };
      });
      const heatInfoEl = winEl.querySelector('#monHeatInfo');
      winEl.querySelectorAll('.h-cell[data-day]').forEach((cell) => {
        cell.onclick = () => {
          selectedDay = cell.dataset.day;
          winEl.querySelectorAll('.h-cell.sel').forEach((c) => c.classList.remove('sel'));
          cell.classList.add('sel');
          const d = heatmap.find((x) => x.date === selectedDay);
          if (d && heatInfoEl) {
            heatInfoEl.innerHTML = `<span class="pill-mono"><b>${d.date}</b></span> 美元 <b>${fmtUsd(d.costUsd)}</b> · Token <b>${fmtTok(d.tokens)}</b> · ${d.requests} 次调用 · ${d.sessions} 个会话`;
          }
        };
      });

      // Bind Insights Controls
      winEl.querySelectorAll('#monCol3Mode button').forEach((btn) => {
        btn.onclick = () => {
          if (col3Mode === btn.dataset.c3) return;
          col3Mode = btn.dataset.c3;
          renderOverlay(true);
        };
      });

      // Bind Sessions Tab (independent render so typing never drops focus)
      if (activeTab === 'sessions') {
        const grid = winEl.querySelector('#monSessGrid');
        const renderSessionCards = () => {
          if (!grid) return;
          const q = searchQuery.trim().toLowerCase();
          const filtered = allConvs.filter((c) => {
            if (workspaceFilter !== 'all' && c.workspace !== workspaceFilter) return false;
            if (!q) return true;
            return `${c.title} ${c.workspace} ${c.model} ${c.id}`.toLowerCase().includes(q);
          });
          const sorted = [...filtered].sort((a, c2) => {
            if (sortBy === 'tokens') return c2.tokens - a.tokens;
            if (sortBy === 'recent') return (c2.lastUpdatedMs || 0) - (a.lastUpdatedMs || 0);
            if (sortBy === 'context') return (c2.contextPct || 0) - (a.contextPct || 0);
            return c2.costUsd - a.costUsd;
          });
          if (!sorted.length) {
            grid.innerHTML = '<div class="bento-card empty-state" style="grid-column:1/-1;">没有匹配的本地会话记录</div>';
            return;
          }
          grid.innerHTML = sorted.map((c) => `
            <div class="sess-card" data-cid="${escHtml(c.id)}" title="点击跳转到该会话">
              ${buildMiniProgressRing(c.contextPct, `${Math.round(c.contextPct || 0)}%`, fmtTok(c.usedContext), theme.accent, theme.trackBg, theme.textMain, theme.textMuted, 50)}
              <div class="sess-info">
                <div class="sess-top">
                  <div class="sess-title">${escHtml(c.title)}</div>
                  <div class="sess-time">${fmtRelTime(c.lastUpdatedMs)}</div>
                </div>
                <div class="sess-tags">
                  <span class="s-chip">${escHtml(c.workspace || '全局对话')}</span>
                  <span class="s-chip"><i class="dot" style="width:6px;height:6px;background:${modelDotColor(c.model, theme.accent)}"></i>${escHtml(c.model)}</span>
                  ${c.compacted ? '<span class="s-chip">已压缩</span>' : ''}
                </div>
                <div class="sess-strip">
                  <span class="usd">${fmtUsd(c.costUsd)}</span>
                  <span><b>${fmtTok(c.tokens)}</b> tok</span>
                  <span><b>${c.turns || 0}</b>轮 · <b>${c.toolCalls || 0}</b>工具</span>
                  <span>${fmtDur(c.activeSec)}</span>
                </div>
              </div>
            </div>
          `).join('');
          grid.querySelectorAll('.sess-card[data-cid]').forEach((card) => {
            card.onclick = () => openConversationById(card.dataset.cid);
          });
        };
        renderSessionCards();

        const searchEl = winEl.querySelector('#monSearch');
        if (searchEl) {
          searchEl.oninput = () => {
            searchQuery = searchEl.value;
            renderSessionCards();
          };
        }
        winEl.querySelectorAll('#monWsPills button').forEach((btn) => {
          btn.onclick = () => {
            workspaceFilter = btn.dataset.ws;
            winEl.querySelectorAll('#monWsPills button').forEach((b2) => b2.classList.toggle('active', b2 === btn));
            renderSessionCards();
          };
        });
        winEl.querySelectorAll('#monSort button').forEach((btn) => {
          btn.onclick = () => {
            sortBy = btn.dataset.s;
            winEl.querySelectorAll('#monSort button').forEach((b2) => b2.classList.toggle('active', b2 === btn));
            renderSessionCards();
          };
        });
      }
    }

    function refreshDashboard(force = false) {
      if (destroyed) return Promise.resolve(null);
      isLoading = true;
      loadError = '';
      if (isOpen) renderOverlay(true);
      return store.loadMonitorDashboard(force)
        .then((data) => {
          isLoading = false;
          loadError = '';
          updateNavVisual();
          if (isOpen) renderOverlay(true);
          return data;
        })
        .catch((err) => {
          isLoading = false;
          loadError = String((err && err.message) || err || '请求失败');
          if (isOpen) renderOverlay(true);
          return null;
        });
    }

    function open() {
      if (destroyed) return;
      if (typeof callbacks.onBeforeOpen === 'function') {
        try { callbacks.onBeforeOpen(); } catch {}
      }
      isOpen = true;
      document.documentElement.setAttribute('data-agy-we-monitor-open', '1');
      renderOverlay(true);
      updateNavVisual();
      refreshDashboard(true);
      if (refreshTimer) clearInterval(refreshTimer);
      refreshTimer = setInterval(() => {
        if (isOpen && !document.hidden) refreshDashboard(false);
      }, 20_000);
    }

    function close() {
      if (!isOpen && !overlayHost) return;
      isOpen = false;
      document.documentElement.removeAttribute('data-agy-we-monitor-open');
      if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
      if (overlayHost) {
        try { overlayHost.remove(); } catch {}
        overlayHost = null;
      }
      lastThemeKey = '';
      lastRenderSig = '';
      updateNavVisual();
    }

    function toggle() {
      if (isOpen) close();
      else open();
    }

    function syncSidebarNav() {
      if (destroyed) return;
      const s = store.getSettings();
      if (s.monitorEnabled === false) {
        if (navBtn) {
          try { navBtn.remove(); } catch {}
          navBtn = null;
        }
        if (isOpen) close();
        return;
      }

      const autoBtn = document.querySelector('button[data-testid="automations-button"]');
      const navParent = autoBtn && autoBtn.parentElement;
      if (!navParent) return;

      if (!navBtn || !navBtn.isConnected || navBtn.parentElement !== navParent) {
        if (navBtn) {
          try { navBtn.remove(); } catch {}
        }
        navBtn = document.createElement('button');
        navBtn.id = 'agy-we-monitor-nav';
        navBtn.type = 'button';
        navBtn.setAttribute('data-agy-zh-skip', 'true');
        navBtn.title = '算力监控台 (Ctrl+Alt+M)';
        navBtn.className = 'agy-button agy-button-custom inline-flex items-center font-medium transition-colors select-none outline-none cursor-pointer flex-grow w-full justify-between font-normal min-w-0 gap-1.5 px-2 rounded-lg py-1.5 bg-transparent text-secondary-foreground hover:bg-sidebar-muted hover:text-foreground';
        navBtn.innerHTML = `
          <span style="display:inline-flex;align-items:center;gap:8px;min-width:0;overflow:hidden;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;opacity:0.92;">
              <path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>
            </svg>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">监控台</span>
          </span>
          <span class="agy-we-mon-badge" style="display:none;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;font-family:ui-monospace,Consolas,monospace;flex-shrink:0;"></span>
        `;
        navBtn.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          toggle();
        };
        navParent.appendChild(navBtn);
      }
      updateNavVisual();
    }

    function onKeyDown(ev) {
      if (destroyed) return;
      if (ev.ctrlKey && ev.altKey && (ev.key === 'm' || ev.key === 'M')) {
        if (store.getSettings().monitorEnabled === false) return;
        ev.preventDefault();
        toggle();
      } else if (ev.key === 'Escape' && isOpen) {
        ev.preventDefault();
        close();
      }
    }

    window.addEventListener('keydown', onKeyDown, true);

    let themeSyncRaf = null;
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      themeObs = new MutationObserver(() => {
        if (destroyed || themeSyncRaf !== null) return;
        themeSyncRaf = requestAnimationFrame(() => {
          themeSyncRaf = null;
          if (destroyed) return;
          updateNavVisual();
          if (isOpen) renderOverlay(false);
        });
      });
      themeObs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-agy-we-theme'],
      });
    }

    const unsub = store.subscribe((topic) => {
      if (destroyed) return;
      if (topic === 'settings' || topic === 'all') {
        syncSidebarNav();
        if (isOpen) renderOverlay(false);
      } else if (topic === 'monitor' || topic === 'update') {
        updateNavVisual();
        if (isOpen) renderOverlay(false);
      } else if (topic === 'telemetry' && isOpen) {
        renderOverlay(false);
      }
    });

    const navPollTimer = setInterval(() => {
      if (!destroyed) syncSidebarNav();
    }, 1800);

    const initialDashTimer = setTimeout(() => {
      if (!destroyed && store.getSettings().monitorEnabled !== false) {
        store.loadMonitorDashboard(false).catch(() => {});
      }
    }, 2200);

    syncSidebarNav();

    return {
      open,
      close,
      toggle,
      isOpen: () => isOpen,
      ensureMounted: () => {
        syncSidebarNav();
        if (isOpen) renderOverlay(false);
      },
      destroy() {
        destroyed = true;
        close();
        clearInterval(navPollTimer);
        clearTimeout(initialDashTimer);
        if (themeSyncRaf !== null) {
          cancelAnimationFrame(themeSyncRaf);
          themeSyncRaf = null;
        }
        if (themeObs) {
          try { themeObs.disconnect(); } catch {}
          themeObs = null;
        }
        unsub();
        window.removeEventListener('keydown', onKeyDown, true);
        if (navBtn) {
          try { navBtn.remove(); } catch {}
          navBtn = null;
        }
      },
    };
  }

  NS.createMonitorView = createMonitorView;
})();
