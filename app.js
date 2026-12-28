const MONETIZATION_CONFIG = {
  heading: 'Next steps',
  disclosure: 'Links below may be affiliate links or resources I created.',
  items: [
    {
      badge: 'Resources & guides',
      title: "The AI-Assisted Web Developer's Prompt & Workflow Kit",
      description:
        'Practical workflows and tested prompts for faster web development — alongside The Complete Web Development Engineering Playbook.',
      ctaLabel: 'Browse guides (Gumroad / Paddle)',
      url: 'https://gumroad.com/', // Replace with your exact Gumroad or Paddle link
    },
    {
      badge: 'Services & portfolio',
      title: 'Mobile website & digital menu for your business',
      description:
        'Need a fast digital menu, a clean mobile landing page, or dynamic QR codes with analytics? View examples and request a quote.',
      ctaLabel: 'View portfolio',
      url: 'https://example-portfolio.com/', // Replace with your portfolio / contact link
    },
  ],
};

const API_CONFIG = {
  enabled: false,
  endpoint: '/api/qr',
  timeoutMs: 8000,
};

(() => {
  'use strict';

  const HISTORY_KEY = 'qr_local_biz_history_v1';
  const HISTORY_LIMIT = 8;
  const FALLBACK_CDN_URL = 'https://unpkg.com/qrcode-generator@1.4.4/qrcode.js';
  const DEFAULT_FG = '#1c1917';
  const DEFAULT_BG = '#ffffff';

  const PRESETS = {
    menu: 'Link / Menu',
    wifi: 'Wi-Fi',
    instagram: 'Instagram',
    whatsapp: 'WhatsApp',
    utm: 'UTM Link',
  };

  const state = {
    preset: 'menu',
    label: '',
    fields: {
      menu: { url: 'https://yourcafe.com/menu' },
      wifi: { ssid: '', security: 'WPA', password: '', hidden: false },
      instagram: { handle: '' },
      whatsapp: { phone: '', message: '' },
      utm: { url: '', source: '', medium: '', campaign: '' },
    },
    style: {
      fgColor: DEFAULT_FG,
      bgColor: DEFAULT_BG,
      ecLevel: 'M',
      exportSize: 1024,
      margin: 4,
      checkContrast: true,
    },
    currentPayload: '',
    currentDefaultLabel: '',
    currentMatrix: null,
    currentValid: false,
    libraryOffline: false,
    libraryLoadAttempted: false,
    history: [],
  };

  let debounceTimer = null;
  let renderToken = 0;

  function isValidHex(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || '').trim());
  }

  function normalizeHex(value) {
    const trimmed = String(value || '').trim();
    if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
      return `#${trimmed.toLowerCase()}`;
    }
    if (isValidHex(trimmed)) {
      return trimmed.toLowerCase();
    }
    return null;
  }

  function isSafeHttpUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      return { valid: false, url: null, error: 'Enter a valid URL.' };
    }

    // Explicitly reject dangerous schemes before prepending https://
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      return {
        valid: false,
        url: null,
        error: 'Only links starting with http:// or https:// are allowed.',
      };
    }

    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return {
          valid: false,
          url: null,
          error: 'Only http:// and https:// links are allowed.',
        };
      }
      if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
        return {
          valid: false,
          url: null,
          error: 'Enter a valid domain (e.g. yourcafe.com/menu).',
        };
      }
      return { valid: true, url: parsed, error: '' };
    } catch {
      return {
        valid: false,
        url: null,
        error: 'Please enter a valid URL.',
      };
    }
  }

  function escapeWifiValue(value) {
    return String(value || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/"/g, '\\"')
      .replace(/:/g, '\\:');
  }

  function extractInstagramHandle(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';

    if (/instagram\.com/i.test(trimmed)) {
      const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      try {
        const parsed = new URL(candidate);
        if (!/(^|\.)instagram\.com$/i.test(parsed.hostname)) {
          return '';
        }
        const segment = parsed.pathname.split('/').filter(Boolean)[0] || '';
        return segment.replace(/^@/, '');
      } catch {
        return '';
      }
    }

    return trimmed.replace(/^@+/, '').split('/')[0].split('?')[0].trim();
  }

  function buildPayload(preset, fields) {
    if (preset === 'menu') {
      const check = isSafeHttpUrl(fields.menu.url);
      if (!check.valid) {
        return { valid: false, payload: '', error: check.error, defaultLabel: 'Link / Menu' };
      }
      const pathPart = check.url.pathname === '/' ? '' : check.url.pathname.slice(0, 24);
      return {
        valid: true,
        payload: check.url.toString(),
        error: '',
        defaultLabel: `${check.url.hostname}${pathPart}`,
      };
    }

    if (preset === 'wifi') {
      const ssid = String(fields.wifi.ssid || '').trim();
      const security = ['WPA', 'WEP', 'nopass'].includes(fields.wifi.security)
        ? fields.wifi.security
        : 'WPA';
      const password = String(fields.wifi.password || '');
      const hidden = Boolean(fields.wifi.hidden);

      if (!ssid) {
        return {
          valid: false,
          payload: '',
          error: 'Enter the Wi-Fi network name (SSID).',
          defaultLabel: 'Wi-Fi',
        };
      }

      if (security !== 'nopass' && !password) {
        return {
          valid: false,
          payload: '',
          error: 'Enter the network password or choose "No password (None)".',
          defaultLabel: `Wi-Fi: ${ssid}`,
        };
      }

      const escapedSsid = escapeWifiValue(ssid);
      const escapedPass = security === 'nopass' ? '' : escapeWifiValue(password);
      const hiddenPart = hidden ? 'H:true;' : '';
      const payload = `WIFI:T:${security};S:${escapedSsid};P:${escapedPass};${hiddenPart};`;

      return {
        valid: true,
        payload,
        error: '',
        defaultLabel: `Wi-Fi: ${ssid}`,
      };
    }

    if (preset === 'instagram') {
      const raw = String(fields.instagram.handle || '').trim();
      if (!raw) {
        return {
          valid: false,
          payload: '',
          error: 'Enter an Instagram username or profile URL.',
          defaultLabel: 'Instagram',
        };
      }
      const handle = extractInstagramHandle(raw);
      if (
        !handle ||
        !/^[a-zA-Z0-9._]{1,30}$/.test(handle) ||
        handle.includes('..') ||
        handle.endsWith('.')
      ) {
        return {
          valid: false,
          payload: '',
          error: 'Invalid Instagram username (use letters, numbers, . or _).',
          defaultLabel: 'Instagram',
        };
      }
      return {
        valid: true,
        payload: `https://instagram.com/${handle}`,
        error: '',
        defaultLabel: `@${handle}`,
      };
    }

    if (preset === 'whatsapp') {
      const rawPhone = String(fields.whatsapp.phone || '').trim();
      const message = String(fields.whatsapp.message || '').trim();
      let digits = rawPhone.replace(/[^\d]/g, '');

      if (digits.startsWith('00')) {
        digits = digits.slice(2);
      }

      if (!digits) {
        return {
          valid: false,
          payload: '',
          error: 'Enter a WhatsApp phone number with country code (e.g. +1 555 234 5678).',
          defaultLabel: 'WhatsApp',
        };
      }

      if (digits.length < 7 || digits.length > 15) {
        return {
          valid: false,
          payload: '',
          error: 'Phone number must contain between 7 and 15 digits.',
          defaultLabel: 'WhatsApp',
        };
      }

      const query = message ? `?text=${encodeURIComponent(message)}` : '';
      return {
        valid: true,
        payload: `https://wa.me/${digits}${query}`,
        error: '',
        defaultLabel: `WhatsApp +${digits}`,
      };
    }

    if (preset === 'utm') {
      const check = isSafeHttpUrl(fields.utm.url);
      if (!check.valid) {
        return { valid: false, payload: '', error: check.error, defaultLabel: 'UTM Link' };
      }

      const source = String(fields.utm.source || '').trim();
      const medium = String(fields.utm.medium || '').trim();
      const campaign = String(fields.utm.campaign || '').trim();

      if (!source && !medium && !campaign) {
        return {
          valid: false,
          payload: '',
          error: 'Fill in at least one UTM parameter (e.g. utm_source).',
          defaultLabel: 'UTM Link',
        };
      }

      if (source) check.url.searchParams.set('utm_source', source);
      if (medium) check.url.searchParams.set('utm_medium', medium);
      if (campaign) check.url.searchParams.set('utm_campaign', campaign);

      return {
        valid: true,
        payload: check.url.toString(),
        error: '',
        defaultLabel: campaign || `${check.url.hostname} (${source || medium})`,
      };
    }

    return { valid: false, payload: '', error: 'Unknown preset.', defaultLabel: 'QR Code' };
  }

  function hexToLinearChannel(channelByte) {
    const srgb = channelByte / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  }

  function getRelativeLuminance(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (
      0.2126 * hexToLinearChannel(r) +
      0.7152 * hexToLinearChannel(g) +
      0.0722 * hexToLinearChannel(b)
    );
  }

  function getContrastAnalysis(fgHex, bgHex, margin) {
    const safeFg = isValidHex(fgHex) ? fgHex : DEFAULT_FG;
    const safeBg = isValidHex(bgHex) ? bgHex : DEFAULT_BG;
    const lumFg = getRelativeLuminance(safeFg);
    const lumBg = getRelativeLuminance(safeBg);
    const ratio = (Math.max(lumFg, lumBg) + 0.05) / (Math.min(lumFg, lumBg) + 0.05);
    const isInverted = lumFg > lumBg;
    const lowMargin = Number(margin) < 2;

    if (ratio < 3) {
      return {
        ratio,
        level: 'error',
        isInverted,
        lowMargin,
        message: `Insufficient contrast (${ratio.toFixed(1)}:1). This QR code may not scan — pick colors with higher contrast.`,
      };
    }

    const warnings = [];
    if (ratio < 4.5) {
      warnings.push(`moderate contrast (${ratio.toFixed(1)}:1; recommended ≥ 4.5:1)`);
    }
    if (isInverted) {
      warnings.push('inverted colors (some older cameras struggle with light-on-dark QR codes)');
    }
    if (lowMargin) {
      warnings.push('narrow quiet zone (at least 2–4 modules recommended for reliable scanning)');
    }

    if (warnings.length > 0) {
      return {
        ratio,
        level: 'warn',
        isInverted,
        lowMargin,
        message: `Scan notice: ${warnings.join('; ')}.`,
      };
    }

    return {
      ratio,
      level: 'ok',
      isInverted,
      lowMargin,
      message: `Good contrast (${ratio.toFixed(1)}:1) — easy to scan.`,
    };
  }

  async function resolveQrPayload(payloadObj, stateSnapshot) {
    if (!API_CONFIG.enabled) {
      return {
        mode: 'static',
        encodedValue: payloadObj.payload,
        originalValue: payloadObj.payload,
        shortId: null,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_CONFIG.timeoutMs);

    try {
      const response = await fetch(API_CONFIG.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          preset: stateSnapshot.preset,
          label: stateSnapshot.label || payloadObj.defaultLabel,
          payload: payloadObj.payload,
          fields: stateSnapshot.fields[stateSnapshot.preset],
          style: stateSnapshot.style,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      if (data && typeof data.shortUrl === 'string' && isSafeHttpUrl(data.shortUrl).valid) {
        return {
          mode: 'dynamic',
          encodedValue: data.shortUrl,
          originalValue: payloadObj.payload,
          shortId: typeof data.id === 'string' ? data.id : null,
        };
      }
      throw new Error('Invalid API response.');
    } catch {
      return {
        mode: 'static',
        encodedValue: payloadObj.payload,
        originalValue: payloadObj.payload,
        shortId: null,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function utf8ToBytes(str) {
    if (typeof TextEncoder === 'function') {
      return Array.from(new TextEncoder().encode(str));
    }
    const bytes = [];
    for (let i = 0; i < str.length; i += 1) {
      let code = str.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0xd800 || code >= 0xe000) {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        i += 1;
        code = 0x10000 + (((code & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
    return bytes;
  }

  function configureQrUtf8() {
    if (typeof window.qrcode !== 'function') return;
    if (window.qrcode.stringToBytesFuncs) {
      window.qrcode.stringToBytesFuncs['UTF-8'] = utf8ToBytes;
    }
    window.qrcode.stringToBytes = utf8ToBytes;
  }

  function ensureQrLibrary() {
    if (typeof window.qrcode === 'function') {
      configureQrUtf8();
      state.libraryOffline = false;
      return Promise.resolve(true);
    }

    if (state.libraryLoadAttempted) {
      return Promise.resolve(false);
    }

    state.libraryLoadAttempted = true;

    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = FALLBACK_CDN_URL;
      script.async = true;
      script.onload = () => {
        if (typeof window.qrcode === 'function') {
          configureQrUtf8();
          state.libraryOffline = false;
          resolve(true);
        } else {
          state.libraryOffline = true;
          resolve(false);
        }
      };
      script.onerror = () => {
        state.libraryOffline = true;
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }

  function generateQrMatrix(text, ecLevel) {
    const safeLevel = ['L', 'M', 'Q', 'H'].includes(ecLevel) ? ecLevel : 'M';
    const qr = window.qrcode(0, safeLevel);
    qr.addData(text, 'Byte');
    qr.make();
    return {
      count: qr.getModuleCount(),
      isDark: (r, c) => qr.isDark(r, c),
    };
  }

  function drawMatrixToCanvas(canvas, matrix, options) {
    const size = Math.max(40, Number(options.size) || 320);
    const margin = Math.max(0, Number(options.margin) || 0);
    const fgColor = isValidHex(options.fgColor) ? options.fgColor : DEFAULT_FG;
    const bgColor = isValidHex(options.bgColor) ? options.bgColor : DEFAULT_BG;

    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, size, size);

    const totalModules = matrix.count + margin * 2;
    const rawCell = size / totalModules;
    const cellSize = rawCell >= 1 ? Math.floor(rawCell) : rawCell;
    const offset = rawCell >= 1 ? Math.floor((size - cellSize * totalModules) / 2) : 0;

    ctx.fillStyle = fgColor;
    for (let r = 0; r < matrix.count; r += 1) {
      for (let c = 0; c < matrix.count; c += 1) {
        if (matrix.isDark(r, c)) {
          const x = offset + (c + margin) * cellSize;
          const y = offset + (r + margin) * cellSize;
          ctx.fillRect(x, y, cellSize, cellSize);
        }
      }
    }
  }

  function buildSvgString(matrix, options) {
    const size = Math.max(128, Number(options.size) || 1024);
    const margin = Math.max(0, Number(options.margin) || 0);
    const fgColor = isValidHex(options.fgColor) ? options.fgColor : DEFAULT_FG;
    const bgColor = isValidHex(options.bgColor) ? options.bgColor : DEFAULT_BG;
    const total = matrix.count + margin * 2;

    const paths = [];
    for (let r = 0; r < matrix.count; r += 1) {
      for (let c = 0; c < matrix.count; c += 1) {
        if (matrix.isDark(r, c)) {
          paths.push(`M${c + margin} ${r + margin}h1v1h-1z`);
        }
      }
    }

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges">`,
      `<rect width="100%" height="100%" fill="${bgColor}"/>`,
      `<path fill="${fgColor}" d="${paths.join('')}"/>`,
      '</svg>',
    ].join('');
  }

  function buildExportFilename(ext) {
    const rawName = (state.label || state.currentDefaultLabel || state.preset)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    return `qr-${rawName || state.preset}.${ext}`;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderExportCanvas(size) {
    const canvas = document.createElement('canvas');
    drawMatrixToCanvas(canvas, state.currentMatrix, {
      size,
      fgColor: state.style.fgColor,
      bgColor: state.style.bgColor,
      margin: state.style.margin,
    });
    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Could not generate PNG image.'));
          }
        }, 'image/png');
        return;
      }
      try {
        const dataUrl = canvas.toDataURL('image/png');
        const bin = atob(dataUrl.split(',')[1]);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          arr[i] = bin.charCodeAt(i);
        }
        resolve(new Blob([arr], { type: 'image/png' }));
      } catch (err) {
        reject(err);
      }
    });
  }

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.preset === 'string' &&
            PRESETS[item.preset] &&
            typeof item.payload === 'string' &&
            item.fields &&
            item.style
        )
        .slice(0, HISTORY_LIMIT);
    } catch {
      return [];
    }
  }

  function saveHistory(items) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
    } catch {

    }
  }

  function addCurrentToHistory() {
    if (!state.currentValid || !state.currentPayload) return;

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      preset: state.preset,
      label: (state.label || state.currentDefaultLabel || PRESETS[state.preset]).slice(0, 60),
      payload: state.currentPayload,
      fields: cloneData(state.fields),
      style: cloneData(state.style),
      createdAt: new Date().toISOString(),
    };

    const fingerprint = (item) =>
      [
        item.preset,
        item.payload,
        item.style.fgColor,
        item.style.bgColor,
        item.style.ecLevel,
        item.style.margin,
      ].join('|');

    const currentFp = fingerprint(entry);
    const deduped = state.history.filter((item) => fingerprint(item) !== currentFp);
    state.history = [entry, ...deduped].slice(0, HISTORY_LIMIT);
    saveHistory(state.history);
    renderHistory();
  }

  const el = {
    editorSection: document.getElementById('editor-section'),
    previewSection: document.getElementById('preview-section'),
    qrForm: document.getElementById('qr-form'),
    presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
    fieldGroups: Array.from(document.querySelectorAll('.preset-fields')),

    menuUrl: document.getElementById('menu-url'),
    wifiSsid: document.getElementById('wifi-ssid'),
    wifiSecurity: document.getElementById('wifi-security'),
    wifiPassword: document.getElementById('wifi-password'),
    toggleWifiPass: document.getElementById('toggle-wifi-pass'),
    wifiHidden: document.getElementById('wifi-hidden'),
    igHandle: document.getElementById('ig-handle'),
    waPhone: document.getElementById('wa-phone'),
    waMessage: document.getElementById('wa-message'),
    utmUrl: document.getElementById('utm-url'),
    utmSource: document.getElementById('utm-source'),
    utmMedium: document.getElementById('utm-medium'),
    utmCampaign: document.getElementById('utm-campaign'),
    entryLabel: document.getElementById('entry-label'),
    formError: document.getElementById('form-error'),

    fgColor: document.getElementById('fg-color'),
    fgHex: document.getElementById('fg-hex'),
    bgColor: document.getElementById('bg-color'),
    bgHex: document.getElementById('bg-hex'),
    resetColorsBtn: document.getElementById('reset-colors-btn'),
    ecLevel: document.getElementById('ec-level'),
    exportSize: document.getElementById('export-size'),
    qrMargin: document.getElementById('qr-margin'),
    marginValue: document.getElementById('margin-value'),
    contrastToggle: document.getElementById('contrast-toggle'),

    qrCanvas: document.getElementById('qr-canvas'),
    qrFallback: document.getElementById('qr-fallback'),
    contrastNotice: document.getElementById('contrast-notice'),
    payloadPreview: document.getElementById('payload-preview'),
    copyPayloadBtn: document.getElementById('copy-payload-btn'),

    downloadPngBtn: document.getElementById('download-png-btn'),
    downloadSvgBtn: document.getElementById('download-svg-btn'),
    copyImageBtn: document.getElementById('copy-image-btn'),
    saveHistoryBtn: document.getElementById('save-history-btn'),
    actionStatus: document.getElementById('action-status'),

    nextStepHeading: document.getElementById('next-step-heading'),
    monetizationList: document.getElementById('monetization-list'),
    monetizationDisclosure: document.getElementById('monetization-disclosure'),

    historyCount: document.getElementById('history-count'),
    clearHistoryBtn: document.getElementById('clear-history-btn'),
    historyEmpty: document.getElementById('history-empty'),
    historyList: document.getElementById('history-list'),

    mobileMiniCanvas: document.getElementById('qr-mini-canvas'),
    mobileBarStatus: document.getElementById('mobile-bar-status'),
    mobileJumpBtn: document.getElementById('mobile-jump-btn'),
    mobilePngBtn: document.getElementById('mobile-png-btn'),
  };

  function trackEvent(eventName, params = {}) {
    if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, params);
    }
  }

  function setActionStatus(message, tone) {
    el.actionStatus.textContent = message || '';
    el.actionStatus.classList.remove('is-ok', 'is-error');
    if (tone === 'ok') el.actionStatus.classList.add('is-ok');
    if (tone === 'error') el.actionStatus.classList.add('is-error');
  }

  function renderMonetization() {
    if (!el.nextStepHeading || !el.monetizationList || !el.monetizationDisclosure) return;
    el.nextStepHeading.textContent = MONETIZATION_CONFIG.heading || 'Next steps';
    el.monetizationDisclosure.textContent = MONETIZATION_CONFIG.disclosure || '';
    el.monetizationList.replaceChildren();

    MONETIZATION_CONFIG.items.forEach((item) => {
      const urlCheck = isSafeHttpUrl(item.url);
      if (!urlCheck.valid) return;

      const card = document.createElement('div');
      card.className = 'next-step-item';

      const badge = document.createElement('p');
      badge.className = 'next-step-badge';
      badge.textContent = item.badge;

      const title = document.createElement('h3');
      title.className = 'next-step-item-title';
      title.textContent = item.title;

      const desc = document.createElement('p');
      desc.className = 'next-step-desc';
      desc.textContent = item.description;

      const link = document.createElement('a');
      link.className = 'next-step-link';
      link.href = urlCheck.url.toString();
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${item.ctaLabel} →`;

      card.append(badge, title, desc, link);
      el.monetizationList.appendChild(card);
    });
  }

  function syncFormFromState() {
    el.presetBtns.forEach((btn) => {
      const active = btn.dataset.preset === state.preset;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    el.fieldGroups.forEach((group) => {
      group.hidden = group.dataset.fields !== state.preset;
    });

    el.menuUrl.value = state.fields.menu.url;
    el.wifiSsid.value = state.fields.wifi.ssid;
    el.wifiSecurity.value = state.fields.wifi.security;
    el.wifiPassword.value = state.fields.wifi.password;
    el.wifiHidden.checked = state.fields.wifi.hidden;
    updateWifiPasswordState();

    el.igHandle.value = state.fields.instagram.handle;
    el.waPhone.value = state.fields.whatsapp.phone;
    el.waMessage.value = state.fields.whatsapp.message;
    el.utmUrl.value = state.fields.utm.url;
    el.utmSource.value = state.fields.utm.source;
    el.utmMedium.value = state.fields.utm.medium;
    el.utmCampaign.value = state.fields.utm.campaign;
    el.entryLabel.value = state.label;

    el.fgColor.value = state.style.fgColor;
    el.fgHex.value = state.style.fgColor;
    el.bgColor.value = state.style.bgColor;
    el.bgHex.value = state.style.bgColor;
    el.ecLevel.value = state.style.ecLevel;
    el.exportSize.value = String(state.style.exportSize);
    el.qrMargin.value = String(state.style.margin);
    el.marginValue.textContent = formatMarginLabel(state.style.margin);
    el.contrastToggle.checked = state.style.checkContrast;
    updateExportButtonLabel();
  }

  function formatMarginLabel(value) {
    const n = Number(value);
    if (n === 1) return '1 module';
    return `${n} modules`;
  }

  function updateExportButtonLabel() {
    el.downloadPngBtn.textContent = `Download PNG (${state.style.exportSize}px)`;
  }

  function updateWifiPasswordState() {
    const isNoPass = state.fields.wifi.security === 'nopass';
    el.wifiPassword.disabled = isNoPass;
    el.toggleWifiPass.disabled = isNoPass;
    el.wifiPassword.placeholder = isNoPass ? 'No password needed' : 'Wi-Fi password';
  }

  function setExportButtonsEnabled(enabled) {
    el.downloadPngBtn.disabled = !enabled;
    el.downloadSvgBtn.disabled = !enabled;
    el.copyImageBtn.disabled = !enabled;
    el.saveHistoryBtn.disabled = !enabled;
    el.mobilePngBtn.disabled = !enabled;
  }

  function clearMiniCanvas() {
    const ctx = el.mobileMiniCanvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#f5f5f4';
    ctx.fillRect(0, 0, el.mobileMiniCanvas.width, el.mobileMiniCanvas.height);
  }

  function showFallbackMessage(message) {
    el.qrCanvas.hidden = true;
    el.qrFallback.hidden = false;
    el.qrFallback.textContent = message;
    clearMiniCanvas();
  }

  function updateContrastBanner() {
    if (!state.style.checkContrast) {
      el.contrastNotice.hidden = true;
      return null;
    }

    const analysis = getContrastAnalysis(
      state.style.fgColor,
      state.style.bgColor,
      state.style.margin
    );
    el.contrastNotice.hidden = false;
    el.contrastNotice.textContent = analysis.message;
    el.contrastNotice.classList.remove('is-ok', 'is-warn', 'is-error');
    el.contrastNotice.classList.add(`is-${analysis.level}`);
    return analysis;
  }

  function formatTimestamp(isoString) {
    try {
      return new Intl.DateTimeFormat('en-US', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(isoString));
    } catch {
      return '';
    }
  }

  function renderHistory() {
    const count = state.history.length;
    el.historyCount.textContent = `${count} / ${HISTORY_LIMIT}`;
    el.clearHistoryBtn.hidden = count === 0;
    el.historyEmpty.hidden = count > 0;
    el.historyList.replaceChildren();

    state.history.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'history-item';

      const top = document.createElement('div');

      const meta = document.createElement('div');
      meta.className = 'history-meta';

      const presetSpan = document.createElement('span');
      presetSpan.className = 'history-preset';
      presetSpan.textContent = PRESETS[item.preset] || item.preset;

      const timeSpan = document.createElement('span');
      timeSpan.textContent = formatTimestamp(item.createdAt);

      meta.append(presetSpan, timeSpan);

      const labelEl = document.createElement('p');
      labelEl.className = 'history-label';
      labelEl.textContent = item.label || PRESETS[item.preset];

      const payloadEl = document.createElement('p');
      payloadEl.className = 'history-payload';
      payloadEl.textContent =
        item.payload.length > 90 ? `${item.payload.slice(0, 90)}…` : item.payload;

      top.append(meta, labelEl, payloadEl);

      const actions = document.createElement('div');
      actions.className = 'history-actions';

      const reloadBtn = document.createElement('button');
      reloadBtn.type = 'button';
      reloadBtn.className = 'btn btn-secondary';
      reloadBtn.textContent = 'Reload';
      reloadBtn.addEventListener('click', () => reloadHistoryItem(item.id));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-ghost';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => deleteHistoryItem(item.id));

      actions.append(reloadBtn, deleteBtn);
      li.append(top, actions);
      el.historyList.appendChild(li);
    });
  }

  function reloadHistoryItem(id) {
    const found = state.history.find((item) => item.id === id);
    if (!found) return;

    state.preset = found.preset;
    state.label = found.label || '';
    state.fields = cloneData(found.fields);
    state.style = cloneData(found.style);
    syncFormFromState();
    setActionStatus('Configuration reloaded from history.', 'ok');
    renderQrPreview();
    el.editorSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function deleteHistoryItem(id) {
    state.history = state.history.filter((item) => item.id !== id);
    saveHistory(state.history);
    renderHistory();
    setActionStatus('Item removed from history.', '');
  }

  function clearHistory() {
    state.history = [];
    saveHistory(state.history);
    renderHistory();
    setActionStatus('Local history cleared.', '');
  }

  async function renderQrPreview() {
    const token = ++renderToken;
    const result = buildPayload(state.preset, state.fields);
    const contrast = updateContrastBanner();

    if (!result.valid) {
      state.currentValid = false;
      state.currentPayload = '';
      state.currentDefaultLabel = result.defaultLabel;
      state.currentMatrix = null;

      el.formError.textContent = result.error;
      el.formError.hidden = false;
      el.payloadPreview.textContent = '—';
      el.copyPayloadBtn.disabled = true;
      setExportButtonsEnabled(false);
      el.mobileBarStatus.textContent = 'Incomplete';
      showFallbackMessage(result.error);
      return;
    }

    el.formError.hidden = true;
    el.formError.textContent = '';

    const resolved = await resolveQrPayload(result, cloneData({
      preset: state.preset,
      label: state.label,
      fields: state.fields,
      style: state.style,
    }));
    if (token !== renderToken) return;

    state.currentValid = true;
    state.currentPayload = resolved.encodedValue;
    state.currentDefaultLabel = result.defaultLabel;
    el.payloadPreview.textContent = resolved.encodedValue;
    el.copyPayloadBtn.disabled = false;

    const libReady = await ensureQrLibrary();
    if (token !== renderToken) return;

    if (!libReady) {
      state.currentMatrix = null;
      setExportButtonsEnabled(false);
      el.mobileBarStatus.textContent = 'Offline (no CDN)';
      showFallbackMessage(
        'You are offline or the QR library could not be loaded from the CDN. Your encoded text is still available below to copy.'
      );
      return;
    }

    try {
      const matrix = generateQrMatrix(resolved.encodedValue, state.style.ecLevel);
      state.currentMatrix = matrix;

      el.qrFallback.hidden = true;
      el.qrCanvas.hidden = false;
      el.qrCanvas.setAttribute(
        'aria-label',
        `QR code for ${state.label || result.defaultLabel}`
      );

      drawMatrixToCanvas(el.qrCanvas, matrix, {
        size: 320,
        fgColor: state.style.fgColor,
        bgColor: state.style.bgColor,
        margin: state.style.margin,
      });

      drawMatrixToCanvas(el.mobileMiniCanvas, matrix, {
        size: 40,
        fgColor: state.style.fgColor,
        bgColor: state.style.bgColor,
        margin: Math.min(2, state.style.margin),
      });

      setExportButtonsEnabled(true);

      if (contrast && contrast.level === 'error') {
        el.mobileBarStatus.textContent = 'Low contrast';
      } else if (contrast && contrast.level === 'warn') {
        el.mobileBarStatus.textContent = 'Check contrast';
      } else {
        el.mobileBarStatus.textContent = 'QR ready';
      }
    } catch {
      state.currentMatrix = null;
      setExportButtonsEnabled(false);
      el.mobileBarStatus.textContent = 'Text too long';
      showFallbackMessage(
        'The entered text is too long for the selected error correction level. Shorten it or switch to level L.'
      );
    }
  }

  function scheduleRender() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(renderQrPreview, 80);
  }

  async function handleDownloadPng() {
    if (!state.currentMatrix) return;
    try {
      const canvas = renderExportCanvas(state.style.exportSize);
      const blob = await canvasToPngBlob(canvas);
      const filename = buildExportFilename('png');
      triggerBlobDownload(blob, filename);
      trackEvent('qr_download', {
        file_format: 'png',
        qr_type: state.preset,
        export_size: state.style.exportSize,
      });
      addCurrentToHistory();
      setActionStatus(`PNG downloaded (${state.style.exportSize}×${state.style.exportSize} px).`, 'ok');
    } catch {
      setActionStatus('Could not export the PNG file. Please try again.', 'error');
    }
  }

  function handleDownloadSvg() {
    if (!state.currentMatrix) return;
    try {
      const svg = buildSvgString(state.currentMatrix, {
        size: state.style.exportSize,
        fgColor: state.style.fgColor,
        bgColor: state.style.bgColor,
        margin: state.style.margin,
      });
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const filename = buildExportFilename('svg');
      triggerBlobDownload(blob, filename);
      trackEvent('qr_download', {
        file_format: 'svg',
        qr_type: state.preset,
        export_size: state.style.exportSize,
      });
      addCurrentToHistory();
      setActionStatus('Vector SVG downloaded.', 'ok');
    } catch {
      setActionStatus('SVG export is unavailable right now.', 'error');
    }
  }

  async function handleCopyImage() {
    if (!state.currentMatrix) return;

    const canCopyImage =
      window.isSecureContext &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof window.ClipboardItem === 'function';

    if (!canCopyImage) {
      setActionStatus(
        'Copying images is not supported in this browser or without HTTPS. Use "Download PNG" to save it.',
        'error'
      );
      return;
    }

    try {
      const canvas = renderExportCanvas(state.style.exportSize);
      const blob = await canvasToPngBlob(canvas);
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      trackEvent('qr_copy', {
        copy_type: 'image',
        qr_type: state.preset,
      });
      setActionStatus('QR image copied to clipboard.', 'ok');
    } catch {
      setActionStatus(
        'Your browser blocked copying the image. Use the "Download PNG" button instead.',
        'error'
      );
    }
  }

  async function handleCopyPayload() {
    if (!state.currentPayload) return;
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      setActionStatus(
        'Automatic copying is unavailable here. Please select the text manually above.',
        'error'
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(state.currentPayload);
      trackEvent('qr_copy', {
        copy_type: 'payload',
        qr_type: state.preset,
      });
      setActionStatus('Encoded text copied to clipboard.', 'ok');
    } catch {
      setActionStatus('Could not copy the text. Please select it manually from the preview box.', 'error');
    }
  }

  function bindEvents() {
    el.qrForm.addEventListener('submit', (event) => {
      event.preventDefault();
      renderQrPreview();
    });

    el.presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextPreset = btn.dataset.preset;
        if (!PRESETS[nextPreset] || nextPreset === state.preset) return;
        state.preset = nextPreset;
        syncFormFromState();
        setActionStatus('', '');
        renderQrPreview();
      });
    });

    el.menuUrl.addEventListener('input', () => {
      state.fields.menu.url = el.menuUrl.value;
      scheduleRender();
    });

    el.wifiSsid.addEventListener('input', () => {
      state.fields.wifi.ssid = el.wifiSsid.value;
      scheduleRender();
    });

    el.wifiSecurity.addEventListener('change', () => {
      state.fields.wifi.security = el.wifiSecurity.value;
      updateWifiPasswordState();
      renderQrPreview();
    });

    el.wifiPassword.addEventListener('input', () => {
      state.fields.wifi.password = el.wifiPassword.value;
      scheduleRender();
    });

    el.toggleWifiPass.addEventListener('click', () => {
      const showing = el.wifiPassword.type === 'text';
      el.wifiPassword.type = showing ? 'password' : 'text';
      el.toggleWifiPass.textContent = showing ? 'Show' : 'Hide';
      el.toggleWifiPass.setAttribute('aria-pressed', showing ? 'false' : 'true');
      el.toggleWifiPass.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });

    el.wifiHidden.addEventListener('change', () => {
      state.fields.wifi.hidden = el.wifiHidden.checked;
      renderQrPreview();
    });

    el.igHandle.addEventListener('input', () => {
      state.fields.instagram.handle = el.igHandle.value;
      scheduleRender();
    });

    el.waPhone.addEventListener('input', () => {
      state.fields.whatsapp.phone = el.waPhone.value;
      scheduleRender();
    });

    el.waMessage.addEventListener('input', () => {
      state.fields.whatsapp.message = el.waMessage.value;
      scheduleRender();
    });

    el.utmUrl.addEventListener('input', () => {
      state.fields.utm.url = el.utmUrl.value;
      scheduleRender();
    });

    el.utmSource.addEventListener('input', () => {
      state.fields.utm.source = el.utmSource.value;
      scheduleRender();
    });

    el.utmMedium.addEventListener('input', () => {
      state.fields.utm.medium = el.utmMedium.value;
      scheduleRender();
    });

    el.utmCampaign.addEventListener('input', () => {
      state.fields.utm.campaign = el.utmCampaign.value;
      scheduleRender();
    });

    el.entryLabel.addEventListener('input', () => {
      state.label = el.entryLabel.value;
    });

    el.fgColor.addEventListener('input', () => {
      state.style.fgColor = el.fgColor.value.toLowerCase();
      el.fgHex.value = state.style.fgColor;
      renderQrPreview();
    });

    el.fgHex.addEventListener('input', () => {
      const normalized = normalizeHex(el.fgHex.value);
      if (normalized) {
        state.style.fgColor = normalized;
        el.fgColor.value = normalized;
        renderQrPreview();
      }
    });

    el.fgHex.addEventListener('blur', () => {
      el.fgHex.value = state.style.fgColor;
    });

    el.bgColor.addEventListener('input', () => {
      state.style.bgColor = el.bgColor.value.toLowerCase();
      el.bgHex.value = state.style.bgColor;
      renderQrPreview();
    });

    el.bgHex.addEventListener('input', () => {
      const normalized = normalizeHex(el.bgHex.value);
      if (normalized) {
        state.style.bgColor = normalized;
        el.bgColor.value = normalized;
        renderQrPreview();
      }
    });

    el.bgHex.addEventListener('blur', () => {
      el.bgHex.value = state.style.bgColor;
    });

    el.resetColorsBtn.addEventListener('click', () => {
      state.style.fgColor = DEFAULT_FG;
      state.style.bgColor = DEFAULT_BG;
      el.fgColor.value = DEFAULT_FG;
      el.fgHex.value = DEFAULT_FG;
      el.bgColor.value = DEFAULT_BG;
      el.bgHex.value = DEFAULT_BG;
      renderQrPreview();
    });

    el.ecLevel.addEventListener('change', () => {
      state.style.ecLevel = el.ecLevel.value;
      renderQrPreview();
    });

    el.exportSize.addEventListener('change', () => {
      state.style.exportSize = Number(el.exportSize.value) || 1024;
      updateExportButtonLabel();
    });

    el.qrMargin.addEventListener('input', () => {
      state.style.margin = Number(el.qrMargin.value);
      el.marginValue.textContent = formatMarginLabel(state.style.margin);
      renderQrPreview();
    });

    el.contrastToggle.addEventListener('change', () => {
      state.style.checkContrast = el.contrastToggle.checked;
      updateContrastBanner();
      renderQrPreview();
    });

    el.downloadPngBtn.addEventListener('click', handleDownloadPng);
    el.downloadSvgBtn.addEventListener('click', handleDownloadSvg);
    el.copyImageBtn.addEventListener('click', handleCopyImage);
    el.copyPayloadBtn.addEventListener('click', handleCopyPayload);
    el.saveHistoryBtn.addEventListener('click', () => {
      addCurrentToHistory();
      setActionStatus('QR code saved to local history.', 'ok');
    });

    el.clearHistoryBtn.addEventListener('click', clearHistory);

    el.mobileJumpBtn.addEventListener('click', () => {
      el.previewSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    el.mobilePngBtn.addEventListener('click', handleDownloadPng);
  }

  function init() {
    state.history = loadHistory();
    renderMonetization();
    syncFormFromState();
    renderHistory();
    bindEvents();
    renderQrPreview();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
