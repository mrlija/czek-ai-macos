'use strict';
// Panely okna OpenCode jako v Claude (uživatel 10. 12. 2026: „nechci na straně sessions, ale rovnou chats“, hledání
// v horní liště, pravý panel o polovinu užší).
// Vlevo: Nový chat, přidání projektu a jeden seznam, kde projekty a chaty patří k sobě (projekt, pod ním jeho
// chaty); hledání je v horní liště a nastavení u profilu. Panel je 260 px, sahá pod lištu a šířka se při otevření
// i zavření mění hned, bez animace. Vpravo: poloviční
// šířka s vlastním tažením – OpenCode mu rezervuje aspoň 480 px (800 px při srovnání vedle sebe), proto se
// šířka nenastavuje přes něj.
// chatsScript() vkládá main.js do stránky (executeJavaScript), CHATS_CSS je součást LOOK_CSS v ocLook.js.

const workspaceCore = require('./workspaceCore');
const installWorkspace = require('./ocWorkspace');
const installQuick = require('./ocQuick');
const worktrees = require('./ocWorktrees');
const workbench = require('./workbench/renderer');
const threadList = require('./workbench/threads');
const { installQueue } = require('./ocQueue');
const { internal } = require('./guard/task-kind.cjs');

const TEXT = {
  cs: {
    search: 'Hledat', newChat: 'Nový chat', addProject: 'Přidat projekt', newAgentIn: 'Nový agent v',
    removeFromSidebar: 'Odebrat z postranního panelu', projectAdded: 'Projekt přidán.',
    projectRemoved: 'Projekt odebrán z postranního panelu.',
    projectError: 'Projekt se nepodařilo upravit.', invalidProject: 'Vyber platnou složku projektu.',
    missingProject: 'Složka projektu už neexistuje.', symlinkProject: 'Složku projektu nelze použít přes symbolický odkaz.',
    protectedProject: 'Tuto složku nelze použít jako projekt.',
    chats: 'Chaty', projects: 'Projekty', showMore: 'Více', showLess: 'Méně', empty: 'Zatím žádné chaty',
    loading: 'Načítám chaty…', settings: 'Nastavení', help: 'Nápověda', profile: 'Profil',
    more: 'Zobrazit všechno', less: 'Skrýt podrobnosti', running: 'pracuje',
    resize: 'Tažením změníš šířku, dvojklik vrátí výchozí', now: 'teď', month: 'měs',
    back: 'Zpět', forward: 'Vpřed',
  },
  en: {
    search: 'Search', newChat: 'New chat', addProject: 'Add project', newAgentIn: 'New Agent in',
    removeFromSidebar: 'Remove from Sidebar', projectAdded: 'Project added.',
    projectRemoved: 'Project removed from the sidebar.',
    projectError: 'Could not update the project.', invalidProject: 'Choose a valid project folder.',
    missingProject: 'The project folder no longer exists.', symlinkProject: 'A project folder cannot be used through a symbolic link.',
    protectedProject: 'This folder cannot be used as a project.',
    chats: 'Chats', projects: 'Projects', showMore: 'More', showLess: 'Less', empty: 'No chats yet',
    loading: 'Loading chats…', settings: 'Settings', help: 'Help', profile: 'Profile',
    more: 'Show everything', less: 'Hide details', running: 'working',
    resize: 'Drag to resize, double-click to reset', now: 'now', month: 'mo',
    back: 'Back', forward: 'Forward',
  },
};

// Běží ve stránce (serializuje se přes toString), nesmí používat nic z okolí.
function page(T, core, initWorkspace, initQuick, initQueue, initWorktrees, initWorkbench, initThreads) {
  if (window.__czekChats) return;
  window.__czekChats = true;
  const en = T.chats === 'Chats';
  const tx = (english, czech) => en ? english : czech;
  const OPEN = 'czek.sidebarFolders';
  const SIDE = 'czek.sidePanelWidth';
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => { try { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))); } catch { return ''; } };
  const here = () => { const m = location.pathname.match(/^\/([^/]+)\/session(?:\/([^/]+))?/); return { dir: m ? unb64(m[1]) : '', id: (m && m[2]) || '' }; };
  const folder = (d) => String(d).split(/[\\/]/).filter(Boolean).pop() || String(d);
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const PIN_KEY = 'czek.pinnedChats';
  const pinned = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(PIN_KEY) || '[]');
    if (Array.isArray(saved)) for (const id of saved) if (typeof id === 'string') pinned.add(id);
  } catch {}
  const pin = id => {
    if (pinned.has(id)) pinned.delete(id); else pinned.add(id);
    try { localStorage.setItem(PIN_KEY, JSON.stringify([...pinned])); } catch {}
    tick();
  };
  const href = c => `/${b64(c.directory)}/session${c.id ? '/' + encodeURIComponent(c.id) : ''}`;
  function go(url) {
    if (url === location.pathname) return;
    // Use the same navigation as the sidebar so OpenCode owns drafts and route transitions.
    const a = el('a', { href: url, hidden: '' });
    document.body.append(a); a.click(); a.remove();
  }
  const iconSvg = (...parts) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [key, value] of Object.entries({
      viewBox: '0 0 24 24', width: '16', height: '16', 'aria-hidden': 'true',
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    })) svg.setAttribute(key, value);
    for (const [tag, attrs] of parts) {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, value);
      svg.append(shape);
    }
    return svg;
  };
  // seznam z minula hned, čerstvý přijde za chvíli; dokud nedorazí, „žádné chaty“ netvrdit (server při startu i vteřiny mlčí)
  const CACHE = 'czek-chats-cache';
  let known = false;
  let chats = [];
  let projects = [];
  let manualProjects = [];
  let hiddenProjects = [];
  try { const c = JSON.parse(localStorage.getItem(CACHE) || '[]'); if (Array.isArray(c)) chats = c.filter((x) => x && x.id && x.time); } catch {}
  let openFolders = {};
  try { const saved = JSON.parse(localStorage.getItem(OPEN) || '{}'); if (saved && typeof saved === 'object' && !Array.isArray(saved)) openFolders = saved; } catch {}
  const moreIn = {};
  const isRootDir = (d) => d === '/' || /^[A-Za-z]:[\\/]?$/i.test(d);
  const ago = (t) => {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 45) return T.now;
    const m = Math.max(1, Math.round(s / 60));
    if (m < 60) return m + 'm';
    const h = Math.round(m / 60);
    if (h < 24) return h + 'h';
    const d = Math.round(h / 24);
    if (d < 45) return d + 'd';
    return Math.round(d / 30) + T.month;
  };
  let busy = {};
  let busyDir = '';
  let busyUntil = 0;
  let loadedAt = 0;
  let loadedPath = '';
  let loading = null;

  const load = async () => {
    const { dir } = here();
    if (loading?.dir === dir) return;
    const previous = loading;
    const task = { dir, controller: new AbortController() };
    loading = task;
    if (previous) {
      clearTimeout(previous.deadline);
      previous.controller.abort();
    }
    const finish = () => {
      clearTimeout(task.deadline);
      if (loading === task) { loading = null; tick(); }
    };
    task.deadline = setTimeout(() => {
      task.controller.abort();
      finish();
    }, 10_000);
    const isCurrent = () => loading === task && !task.controller.signal.aborted && here().dir === dir;
    const options = { signal: task.controller.signal };
    loadedAt = Date.now();
    loadedPath = location.pathname;
    try {
      const r = await fetch('/experimental/session?roots=true&limit=200', options);
      const sessions = r.ok ? await r.json() : null;
      if (!isCurrent()) return;
      if (Array.isArray(sessions)) {
        chats = sessions.filter((s) => !s.parentID && !(s.time && s.time.archived)).sort((a, b) => b.time.updated - a.time.updated)
          // než chat dostane jméno, jmenuje se v OpenCode „New session - 2026-12-25T22:42:09.123Z“
          .map((s) => (/^New session - \d{4}-\d\d-\d\dT/.test(s.title) ? { ...s, title: T.newChat } : s));
        known = true;
        try { localStorage.setItem(CACHE, JSON.stringify(chats.slice(0, 80).map(({ id, title, directory, time }) => ({ id, title, directory, time })))); } catch {}
      }
      const pr = await fetch('/project', options);
      const listed = pr.ok ? await pr.json() : null;
      if (!isCurrent()) return;
      if (Array.isArray(listed)) projects = listed.filter((p) => p && (p.worktree || p.directory) && !isRootDir(p.worktree || p.directory));
      try {
        const savedProjects = await window.__ZDARMA__.projectFolders('get');
        if (!isCurrent()) return;
        if (!savedProjects?.ok) showProjectError(savedProjects?.error);
        else {
          manualProjects = Array.isArray(savedProjects.value?.added) ? savedProjects.value.added : [];
          hiddenProjects = Array.isArray(savedProjects.value?.hidden) ? savedProjects.value.hidden : [];
        }
      } catch (error) {
        if (isCurrent()) showProjectError(error);
      }
      if (dir) {
        const st = await fetch('/session/status?directory=' + encodeURIComponent(dir), options);
        const snapshot = st.ok ? await st.json() : null;
        if (isCurrent() && snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
          busy = snapshot;
          busyDir = dir;
          // Keep the last confirmed activity briefly across failed status polls.
          busyUntil = performance.now() + 15_000;
        }
      } else {
        busy = {};
        busyDir = '';
      }
    } catch { /* server se restartuje – zkusí se znovu */ }
    finally { finish(); }
  };

  // jméno a fotka účtu z hlavního procesu (přes preload, stejně jako nastavení)
  let me = null;
  const paintProfile = () => {
    if (!me || !me.name) return;
    document.querySelectorAll('[data-czek-profile]').forEach((b) => {
      b.querySelector('span').textContent = me.name;
      b.querySelector('i').replaceChildren(me.picture ? el('img', { src: me.picture, alt: '' }) : me.name[0].toUpperCase());
    });
  };
  const askProfile = () => window.postMessage({ czekReq: { n: 'profile', op: 'profile' } }, location.origin);
  window.addEventListener('message', (e) => {
    const r = e.data && e.data.czekRes;
    if (r && r.n === 'profile' && r.res && !r.res.error) { me = r.res; paintProfile(); }
  });
  window.addEventListener('czek-profile', askProfile);
  askProfile();

  const railClick = (nav, icon) => nav.querySelector(`[data-component="sidebar-rail"] button[data-icon="${icon}"]`)?.click();

  const sameDir = (a, b) => {
    const clean = (value) => String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const left = clean(a), right = clean(b);
    return /win/i.test(navigator.platform || '') ? left.toLowerCase() === right.toLowerCase() : left === right;
  };

  function projectErrorText(error) {
    const data = error?.projectError || error?.error || error;
    const keys = {
      invalid_path: 'invalidProject',
      missing_directory: 'missingProject',
      symlink: 'symlinkProject',
      protected_directory: 'protectedProject',
    };
    const message = T[keys[data?.code] || 'projectError'];
    return String(message).replace(/\{(\w+)\}/g, (_match, key) => String(data?.details?.[key] ?? ''));
  }

  function showProjectError(error) {
    clearTimeout(statusTimer);
    actionStatus.textContent = projectErrorText(error);
    actionStatus.hidden = false;
    statusTimer = setTimeout(() => { actionStatus.hidden = true; }, 8000);
  }

  function showProjectNotice(message) {
    clearTimeout(statusTimer);
    actionStatus.textContent = message;
    actionStatus.hidden = false;
    statusTimer = setTimeout(() => { actionStatus.hidden = true; }, 5000);
  }

  async function projectRequest(operation, arg) {
    let response;
    try { response = await window.__ZDARMA__.projectFolders(operation, arg); } catch (error) {
      throw Object.assign(new Error('Project action failed'), { projectError: { code: 'project_action_failed', cause: error?.message } });
    }
    if (!response?.ok) throw Object.assign(new Error('Project action failed'), { projectError: response?.error });
    return response.value;
  }

  async function addProject() {
    const picked = await window.__ZDARMA__.pickFolder({ title: T.addProject });
    if (!picked) return;
    const dir = Array.isArray(picked) ? picked[0] : picked;
    const saved = await projectRequest('add', { directory: dir });
    manualProjects = saved.added || [];
    hiddenProjects = saved.hidden || [];
    showProjectNotice(T.projectAdded);
    const canonical = manualProjects.find((item) => sameDir(item, dir)) || dir;
    location.assign(`/${b64(canonical)}/session`);
  }

  let outsideProfileMenu;
  for (const type of ['pointerdown', 'focusin']) {
    document.addEventListener(type, (e) => outsideProfileMenu?.(e.target));
  }
  const build = (nav) => {
    const addFolder = el('button', { type: 'button', 'data-czek-add-folder': '' }, el('i', { 'aria-hidden': 'true' }), el('span', {}, T.addProject));
    addFolder.addEventListener('click', () => addProject().catch(showProjectError));
    // Dole je Profil a přímý vstup do Nastavení; nabídka profilu zachovává položky dřívější horní lišty.
    const menu = el('div', { 'data-czek-menu': '', role: 'menu', 'aria-label': T.profile, hidden: '' });
    const profile = el('button', { type: 'button', 'data-czek-profile': '', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, el('i', { 'aria-hidden': 'true' }, T.profile[0]), el('span', {}, T.profile));
    const settingsPath = [
      'M12.22 2h-.44a2 2 0 0 0-1.99 1.82l-.06.65a2 2 0 0 1-1 1.73l-.57.33a2 2 0 0 1-2 .03l-.55-.3a2 2 0 0 0-2.73.73l-.22.38',
      'a2 2 0 0 0 .73 2.73l.55.3a2 2 0 0 1 1 1.73v.66a2 2 0 0 1-1 1.73l-.55.3a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.55-.3a2 2 0 0 1 2 .03l.57.33',
      'a2 2 0 0 1 1 1.73l.06.65A2 2 0 0 0 11.78 22h.44a2 2 0 0 0 1.99-1.82l.06-.65a2 2 0 0 1 1-1.73l.57-.33a2 2 0 0 1 2-.03l.55.3a2 2 0 0 0 2.73-.73l.22-.38',
      'a2 2 0 0 0-.73-2.73l-.55-.3a2 2 0 0 1-1-1.73v-.66a2 2 0 0 1 1-1.73l.55-.3a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.55.3a2 2 0 0 1-2-.03l-.57-.33a2 2 0 0 1-1-1.73l-.06-.65A2 2 0 0 0 12.22 2z',
    ].join(' ');
    const settingsGear = el('button', { type: 'button', 'data-czek-settings-gear': '', 'aria-label': T.settings, title: T.settings },
      iconSvg(['path', { d: settingsPath }],
        ['circle', { cx: '12', cy: '12', r: '3' }]));
    const items = [];
    const close = (restoreFocus = false) => {
      menu.hidden = true;
      profile.setAttribute('aria-expanded', 'false');
      if (outsideProfileMenu === closeIfOutside) outsideProfileMenu = undefined;
      if (restoreFocus && profile.isConnected) profile.focus({ preventScroll: true });
    };
    const closeIfOutside = (target) => {
      if (!menu.contains(target) && !profile.contains(target)) close();
    };
    const openAt = (index = 0) => {
      outsideProfileMenu?.(profile);
      outsideProfileMenu = closeIfOutside;
      menu.hidden = false;
      profile.setAttribute('aria-expanded', 'true');
      items[index]?.focus({ preventScroll: true });
    };
    const item = (label, run) => {
      const b = el('button', { type: 'button', role: 'menuitem', tabindex: '-1' }, label);
      b.addEventListener('click', () => { close(true); run(); });
      items.push(b);
      menu.append(b);
    };
    // klíče, zobrazení i zbytek dřívější horní lišty je v nastavení (src/ocSettings.js)
    const settingsAt = (s) => (window.__czekOpenSettings ? window.__czekOpenSettings(s) : railClick(nav, 'settings-gear'));
    settingsGear.addEventListener('click', () => settingsAt('general'));
    item(T.settings, () => settingsAt('general'));
    item(T.help, () => (window.__czekOpenHelp ? window.__czekOpenHelp() : railClick(nav, 'help')));
    profile.addEventListener('click', () => { if (menu.hidden) openAt(); else close(true); });
    profile.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        openAt(e.key === 'ArrowUp' ? items.length - 1 : 0);
      } else if (e.key === 'Escape' && !menu.hidden) {
        e.preventDefault(); e.stopPropagation();
        close(true);
      }
    });
    menu.addEventListener('keydown', (e) => {
      if (menu.hidden) return;
      if (e.key === 'Tab') {
        // Resume native Tab/Shift+Tab order from the trigger, not a hidden item.
        close(true);
        return;
      }
      if (!['Escape', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { close(true); return; }
      const index = items.indexOf(document.activeElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
        : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus({ preventScroll: true });
    });
    const newChat = el('a', { 'data-czek-new': '' }, el('i', { 'aria-hidden': 'true' }), el('span', {}, T.newChat));
    const row = (item, action, attrs, title, text) => {
      if (!action) return item;
      const b = el('button', { type: 'button', ...attrs, 'aria-label': title, title }, el('i', { 'aria-hidden': 'true' }), text);
      b.onclick = action;
      return el('div', { 'data-czek-row': '' }, item, b);
    };
    const root = el('div', { 'data-czek-chats': '' },
      row(newChat, trees?.show, { 'data-czek-trees': '' }, trees?.title, ''),
      row(addFolder, tools?.agents, { 'data-czek-agents': '', 'aria-keyshortcuts': 'Control+Shift+J' },
        tx('Parallel agents', 'Souběžní agenti') + ' · Ctrl Shift J', tx('Agents', 'Agenti')),
      threads.control(),
      el('div', { 'data-czek-list': '' }),
      el('div', { 'data-czek-foot': '' }, menu, profile, settingsGear));
    nav.append(root);
    paintProfile();
    return root;
  };

  const dialog = el('dialog', { 'data-czek-chat-dialog': '' });
  document.body.append(dialog);
  function confirmChat(title, label, value) {
    return new Promise(resolve => {
      const field = value === undefined ? null : el('input', { 'aria-label': label, maxlength: '200', value });
      const heading = el('h2', { id: 'czek-chat-dialog-title' }, title);
      dialog.setAttribute('aria-labelledby', heading.id);
      const cancel = el('button', { type: 'submit', value: 'cancel' }, tx('Cancel', 'Zrušit'));
      const submit = el('button', { type: 'submit', value: 'apply' }, label);
      dialog.replaceChildren(el('form', { method: 'dialog' }, heading, ...(field ? [field] : []),
        el('footer', {}, submit, cancel)));
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'apply' ? (field ? field.value.trim() : true) : null), { once: true });
      dialog.showModal();
      if (field) { field.focus(); field.select(); } else cancel.focus();
    });
  }

  const chatMenu = el('div', { 'data-czek-chat-menu': '', role: 'menu', hidden: '' });
  document.body.append(chatMenu);
  let menuButton;
  let menuButtonExpanded = 'false';
  const closeChatMenu = (restoreFocus = false) => {
    const trigger = menuButton;
    menuButton = null;
    chatMenu.hidden = true;
    trigger?.setAttribute('aria-expanded', menuButtonExpanded);
    if (restoreFocus && trigger?.isConnected) trigger.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', e => {
    if (!chatMenu.contains(e.target) && !menuButton?.contains(e.target)) closeChatMenu();
  });
  const closeChatMenuAfterLayout = () => {
    const trigger = menuButton;
    const restoreFocus = !chatMenu.hidden && chatMenu.contains(document.activeElement);
    closeChatMenu();
    if (!restoreFocus || !trigger?.isConnected) return;
    const sidebar = trigger.closest('[data-czek-open="chats"]');
    if (!sidebar) return;
    const visibleIn = (node, bounds) => {
      const r = node?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0
        && r.top < Math.min(innerHeight, bounds?.bottom ?? innerHeight)
        && r.bottom > Math.max(0, bounds?.top ?? 0)
        && r.left < Math.min(innerWidth, bounds?.right ?? innerWidth)
        && r.right > Math.max(0, bounds?.left ?? 0);
    };
    const listBounds = trigger.closest('[data-czek-list]')?.getBoundingClientRect();
    const fallback = sidebar.querySelector('[data-czek-new]');
    const next = visibleIn(trigger, listBounds) ? trigger : visibleIn(fallback) ? fallback : null;
    next?.focus({ preventScroll: true });
  };
  document.addEventListener('scroll', e => {
    if (e.target?.contains?.(menuButton)) closeChatMenuAfterLayout();
  }, true);
  window.addEventListener('resize', closeChatMenuAfterLayout);
  chatMenu.addEventListener('keydown', e => {
    const buttons = [...chatMenu.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      closeChatMenu(true);
      if (e.key === 'Escape') e.preventDefault();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1
        : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  });
  const actionStatus = el('div', { 'data-czek-chat-status': '', role: 'status', hidden: '' });
  document.body.append(actionStatus);
  let statusTimer;
  function showChatError() {
    clearTimeout(statusTimer);
    actionStatus.textContent = tx('Chat action failed. Try again.', 'Akce chatu selhala. Zkus to znovu.');
    actionStatus.hidden = false;
    statusTimer = setTimeout(() => { actionStatus.hidden = true; }, 5000);
  }
  async function chatRequest(chat, method, body, resource = '') {
    const response = await fetch(`/session/${encodeURIComponent(chat.id)}${resource}?directory=${encodeURIComponent(chat.directory)}`, {
      method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`Chat API ${response.status}`);
    return response.json();
  }
  function trashIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 16 16');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('data-czek-remove-icon', '');
    const shape = document.createElementNS(ns, 'path');
    shape.setAttribute('d', 'M3 4h10M5 4V2.5h6V4m-7 .5.6 9h6.8l.6-9M6.5 6.5v5m3-5v5');
    icon.append(shape);
    return icon;
  }
  function showActionMenu(actions, trigger, point, onError = showChatError, kind = 'chat') {
    closeChatMenu();
    chatMenu.dataset.kind = kind;
    chatMenu.replaceChildren(...actions.map(([label, run, icon]) => {
      const content = icon === 'remove' ? [trashIcon(), label] : [label];
      const b = el('button', { type: 'button', role: 'menuitem', tabindex: '-1' }, ...content);
      b.addEventListener('click', () => { closeChatMenu(true); run().catch(onError); });
      return b;
    }));
    menuButton = trigger;
    menuButtonExpanded = trigger.getAttribute('aria-expanded') || 'false';
    trigger.setAttribute('aria-expanded', 'true');
    const rect = trigger.getBoundingClientRect();
    chatMenu.hidden = false;
    chatMenu.style.left = `${Math.max(4, Math.min(point?.x ?? rect.right, innerWidth - chatMenu.offsetWidth - 4))}px`;
    chatMenu.style.top = `${Math.max(4, Math.min(point?.y ?? rect.bottom, innerHeight - chatMenu.offsetHeight - 4))}px`;
    chatMenu.firstElementChild.focus({ preventScroll: true });
  }
  function showChatMenu(chat, trigger, point) {
    if (!chatMenu.hidden && menuButton === trigger && !point) { closeChatMenu(true); return; }
    const actions = [
      [tx('Rename', 'Přejmenovat'), async () => {
        const name = await confirmChat(tx('Rename chat', 'Přejmenovat chat'), tx('Save', 'Uložit'), chat.title);
        if (!name || name === chat.title) return;
        await chatRequest(chat, 'PATCH', { title: name });
        await load();
      }],
      [pinned.has(chat.id) ? tx('Unpin', 'Odepnout') : tx('Pin', 'Připnout'), async () => pin(chat.id)],
      ...threads.menu(chat),
      [tx('Export', 'Exportovat'), async () => {
        const info = await chatRequest(chat, 'GET');
        const messages = await chatRequest(chat, 'GET', null, '/message');
        const url = URL.createObjectURL(new Blob([JSON.stringify({ info, messages }, null, 2)], { type: 'application/json' }));
        el('a', { href: url, download: `${chat.id}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }],
      [tx('Archive', 'Archivovat'), async () => {
        await chatRequest(chat, 'PATCH', { time: { archived: Date.now() } });
        if (here().id === chat.id) location.assign(`/${b64(chat.directory)}/session`);
        else await load();
      }],
      [tx('Delete…', 'Smazat…'), async () => {
        if (!await confirmChat(`${tx('Delete chat?', 'Smazat chat?')} ${chat.title}`, tx('Delete', 'Smazat'))) return;
        await chatRequest(chat, 'DELETE');
        if (pinned.has(chat.id)) pin(chat.id);
        if (here().id === chat.id) location.assign(`/${b64(chat.directory)}/session`);
        else await load();
      }],
    ];
    showActionMenu(actions, trigger, point);
  }
  async function removeProjectFromSidebar(dir) {
    const result = await projectRequest('remove', { directory: dir });
    manualProjects = result.state?.added || [];
    hiddenProjects = result.state?.hidden || [];
    document.querySelectorAll('[data-czek-chats]').forEach((root) => { root.czekKey = ''; });
    showProjectNotice(T.projectRemoved);
    tick();
    await load();
  }
  function showProjectMenu(dir, trigger, point) {
    if (!chatMenu.hidden && menuButton === trigger && !point) { closeChatMenu(true); return; }
    showActionMenu([[T.removeFromSidebar, () => removeProjectFromSidebar(dir), 'remove']], trigger, point, showProjectError, 'project');
  }

  const activity = new Map();
  window.addEventListener('czek:threads', event => {
    try {
      const { waiting, running, errors } = JSON.parse(event.detail);
      activity.clear();
      for (const id of running) activity.set(id, 'running');
      for (const id of errors) activity.set(id, 'error');
      for (const [id] of waiting) activity.set(id, 'waiting');
    } catch {}
  });
  window.dispatchEvent(new Event('czek:threads-ready'));
  const isBusy = (id, dir) => {
    const type = dir && busyDir === dir && performance.now() < busyUntil ? busy[id]?.type : null;
    return type === 'busy' || type === 'retry';
  };
  const paintBusy = (entry, id, dir) => {
    const state = activity.get(id);
    if (state === 'waiting' || state === 'error') {
      const label = state === 'waiting' ? tx('Needs your reply', 'Čeká na odpověď') : tx('Task failed', 'Úloha selhala');
      if (entry.state !== state) {
        entry.badge?.remove();
        entry.badge = el('i', { 'data-cw-state': state, title: label, 'aria-label': label, role: 'img' }, state === 'waiting' ? '?' : '!');
        entry.link.append(entry.badge);
      }
      entry.state = state; return;
    }
    if (entry.state) { entry.badge?.remove(); entry.badge = null; entry.state = ''; }
    if (state === 'running' || isBusy(id, dir)) {
      if (!entry.badge) { entry.badge = el('i', { 'data-czek-busy': '', title: T.running }); entry.link.append(entry.badge); }
    } else if (entry.badge) { entry.badge.remove(); entry.badge = null; }
  };
  const fill = (root) => {
    const cur = here();
    const { visible, mode, version, marked } = threads.collect(root, chats);
    const dirs = [];
    const hidden = (dir) => hiddenProjects.some((candidate) => sameDir(candidate, dir));
    const remember = (dir) => { if (dir && !isRootDir(dir) && !hidden(dir) && !dirs.some((item) => sameDir(item, dir))) dirs.push(dir); };
    const shownChats = visible.filter(c => !hidden(c.directory));
    const rest = shownChats.filter(c => !pinned.has(c.id));
    if (mode === 'open') remember(cur.dir);
    for (const c of rest) remember(c.directory);
    if (mode === 'open') {
      for (const p of projects) remember(p.worktree || p.directory);
      for (const dir of manualProjects) remember(dir);
    }
    const latest = (dir) => rest.reduce((t, c) => sameDir(c.directory, dir) ? Math.max(t, c.time.updated) : t, 0);
    dirs.sort((a, b) => (sameDir(a, cur.dir) ? -1 : sameDir(b, cur.dir) ? 1 : latest(b) - latest(a)));
    const expanded = (dir) => Object.hasOwn(openFolders, dir) ? !!openFolders[dir] : mode !== 'open' || sameDir(dir, cur.dir) || (!cur.dir && dir === dirs[0]);
    const LIMIT = 8;
    // čas chatu se při práci agenta mění pořád; překreslit jen když se změní složka, pořadí nebo popisek stáří
    const key = JSON.stringify([cur, dirs, manualProjects, hiddenProjects, openFolders, moreIn, mode, version, marked,
      [...pinned], shownChats.map((c) => [c.id, c.directory, c.title, ago(c.time.updated)])]);
    if (root.czekKey === key) {
      for (const [id, entry] of root.czekBusyLinks) paintBusy(entry, id, cur.dir);
      return;
    }
    root.czekBusyLinks = new Map();
    root.czekKey = key;
    const dir = cur.dir || (chats[0] && chats[0].directory) || '';
    const add = root.querySelector('[data-czek-new]');
    add.setAttribute('href', dir ? `/${b64(dir)}/session` : '/');
    add.title = dir;
    const list = root.querySelector('[data-czek-list]');
    const scroll = list.scrollTop;
    const active = document.activeElement;
    const menuInList = menuButton && list.contains(menuButton);
    const focusOrigin = menuInList && chatMenu.contains(active) ? menuButton : active;
    const focusRow = list.contains(focusOrigin) && focusOrigin?.parentElement;
    const focusId = focusRow && focusRow.getAttribute('data-czek-chat-id');
    if (menuInList) closeChatMenu();
    let nextFocus;
    const nodes = [];
    const makeRow = (c) => {
      const a = el('a', { href: `/${b64(c.directory)}/session/${c.id}`, title: `${c.title}\n${c.directory}`,
        'aria-haspopup': 'menu', 'aria-expanded': 'false' },
        el('span', {}, c.title), el('small', {}, ago(c.time.updated)));
      if (c.id === cur.id) a.setAttribute('aria-current', 'page');
      threads.decorate(a, c);
      const entry = { link: a, badge: null };
      root.czekBusyLinks.set(c.id, entry);
      paintBusy(entry, c.id, cur.dir);
      const row = el('div', { 'data-czek-chat-row': '', 'data-czek-chat-id': c.id }, a);
      if (c.id === focusId) nextFocus = a;
      a.addEventListener('keydown', (event) => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = row.getBoundingClientRect();
        showChatMenu(c, a, { x: bounds.right, y: bounds.bottom });
      });
      row.addEventListener('contextmenu', e => {
        e.preventDefault();
        showChatMenu(c, a, { x: e.clientX, y: e.clientY });
      });
      return row;
    };
    if (shownChats.some(c => pinned.has(c.id))) {
      nodes.push(el('h3', {}, tx('Pinned', 'Připnuté')));
      for (const c of shownChats) if (pinned.has(c.id)) nodes.push(makeRow(c));
    }
    if (mode === 'open') nodes.push(el('h3', {}, T.projects));
    if (mode === 'projects') threads.group(nodes, rest, makeRow);
    else for (const folderDir of dirs) {
      const mine = rest.filter((c) => sameDir(c.directory, folderDir));
      const open = expanded(folderDir);
      const group = el('div', { 'data-czek-folder-group': '', 'data-dir': folderDir });
      const head = el('button', { type: 'button', 'data-czek-folder': '', 'aria-expanded': String(open), 'aria-haspopup': 'menu',
        'aria-keyshortcuts': 'Shift+F10', title: folderDir },
        el('i', { 'aria-hidden': 'true' }), el('span', {}, folder(folderDir)));
      const create = el('button', { type: 'button', 'data-czek-project-new': '',
        title: `${T.newAgentIn} ${folder(folderDir)}`, 'aria-label': `${T.newAgentIn} ${folder(folderDir)}` }, '+');
      create.addEventListener('click', (event) => {
        event.stopPropagation();
        location.assign(`/${b64(folderDir)}/session`);
      });
      const headRow = el('div', { 'data-czek-folder-head': '' }, head, create);
      const contextMenu = (event) => {
        event.preventDefault();
        showProjectMenu(folderDir, head, { x: event.clientX, y: event.clientY });
      };
      headRow.addEventListener('contextmenu', contextMenu);
      head.addEventListener('keydown', (event) => {
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
        event.preventDefault();
        event.stopPropagation();
        const bounds = headRow.getBoundingClientRect();
        showProjectMenu(folderDir, head, { x: bounds.right, y: bounds.bottom });
      });
      head.addEventListener('click', () => {
        openFolders[folderDir] = !open;
        try { localStorage.setItem(OPEN, JSON.stringify(openFolders)); } catch {}
        if (!open && !sameDir(folderDir, cur.dir) && !mine.length) location.assign(`/${b64(folderDir)}/session`);
        root.czekKey = '';
        fill(root);
      });
      group.append(headRow);
      if (open) {
        const shown = moreIn[folderDir] ? mine : mine.filter((c, i) => i < LIMIT || c.id === cur.id);
        for (const c of shown) group.append(makeRow(c));
        if (mine.length > LIMIT) {
          const toggle = el('button', { type: 'button', 'data-czek-show-older': '', 'aria-expanded': String(!!moreIn[folderDir]) },
            moreIn[folderDir] ? T.showLess : T.showMore);
          toggle.addEventListener('click', () => { moreIn[folderDir] = !moreIn[folderDir]; root.czekKey = ''; fill(root); });
          group.append(toggle);
        }
      }
      nodes.push(group);
    }
    if (!dirs.length && !shownChats.length) nodes.push(el('p', {}, known ? T.empty : T.loading));
    list.replaceChildren(...nodes);
    list.scrollTop = scroll;
    if (focusId) (nextFocus || add).focus({ preventScroll: true });
  };

  // pravý panel: úchop na levé hraně, šířka v --czek-side-w
  const setSide = (w) => {
    if (w) document.documentElement.style.setProperty('--czek-side-w', `${Math.round(w)}px`);
    else document.documentElement.style.removeProperty('--czek-side-w');
  };
  setSide(Number(localStorage.getItem(SIDE)) || 0);
  const grip = (side) => {
    const g = el('div', { 'data-czek-grip': '', title: T.resize });
    g.addEventListener('pointerdown', (down) => {
      down.preventDefault();
      g.setPointerCapture(down.pointerId);
      const right = side.getBoundingClientRect().right;
      const max = side.parentElement.getBoundingClientRect().width - 360;
      let w = 0;
      const move = (e) => { w = Math.max(280, Math.min(max, right - e.clientX)); setSide(w); };
      const up = () => {
        g.removeEventListener('pointermove', move);
        g.removeEventListener('pointerup', up);
        if (w) localStorage.setItem(SIDE, String(Math.round(w)));
      };
      g.addEventListener('pointermove', move);
      g.addEventListener('pointerup', up);
    });
    g.addEventListener('dblclick', () => { localStorage.removeItem(SIDE); setSide(0); });
    side.append(g);
  };

  // Kontext: nahoře jen model, využití a tokeny; zbytek až po rozkliknutí
  let allContext = false;
  const slimContext = () => {
    const grid = document.querySelector('#review-panel .scroll-view__viewport > div > div.grid');
    if (!grid || grid.children.length < 10) return;
    const box = grid.parentElement;
    const want = allContext ? 'all' : 'slim';
    if (box.getAttribute('data-czek-ctx') !== want) box.setAttribute('data-czek-ctx', want);
    let more = box.querySelector(':scope > [data-czek-more]');
    if (!more) {
      more = el('button', { type: 'button', 'data-czek-more': '' });
      more.addEventListener('click', () => { allContext = !allContext; tick(); });
      grid.after(more);
    }
    const label = allContext ? T.less : T.more;
    if (more.textContent !== label) more.textContent = label;
  };

  function syncSessionActions() {
    const current = here().id;
    const activeMenu = [...document.querySelectorAll('[data-czek-open="chats"] [data-czek-chat-row] a')]
      .some(link => link.getAttribute('aria-current') === 'page' && link.pathname.endsWith('/' + current));
    document.documentElement.toggleAttribute('data-czek-sidebar-actions', activeMenu);
  }

  const NAV_W = 260;
  const sidebarClosed = (nav) => !!nav.querySelector('[data-component="sidebar-rail"]')?.nextElementSibling?.hasAttribute('inert');
  const sidebarToggle = () => [...document.querySelectorAll('header button')]
    .find((b) => /postranní panel|sidebar/i.test(b.getAttribute('aria-label') || b.title || ''));

  // šířka otevřeného panelu pro odsazení hlavního sloupce (--main-left)
  function navWidth() {
    const nav = document.querySelector('[data-component="sidebar-nav-desktop"]');
    const rect = nav?.getBoundingClientRect();
    const w = `${rect ? Math.round(rect.width) : 0}px`;
    const edge = `${rect?.right ?? 0}px`;
    const root = document.documentElement;
    if (root.style.getPropertyValue('--czek-nav-w') !== w) root.style.setProperty('--czek-nav-w', w);
    if (root.style.getPropertyValue('--czek-divider-x') !== edge) root.style.setProperty('--czek-divider-x', edge);
  }

  function syncSidebar(nav) {
    if (!nav.matches('[data-component="sidebar-nav-desktop"]')) {
      const closed = sidebarClosed(nav);
      if (!closed && nav.getBoundingClientRect().width > 150) {
        if (nav.getAttribute('data-czek-open') !== 'chats') nav.setAttribute('data-czek-open', 'chats');
      } else nav.removeAttribute('data-czek-open');
      return;
    }
    const open = !sidebarClosed(nav);
    const width = open ? `${NAV_W}px` : '0px';
    if (nav.style.getPropertyValue('width') !== width || nav.style.getPropertyPriority('width') !== 'important') {
      nav.style.setProperty('width', width, 'important');
    }
    if (open) {
      if (nav.getAttribute('data-czek-open') !== 'chats') nav.setAttribute('data-czek-open', 'chats');
    } else if (nav.getBoundingClientRect().width < 8) {
      nav.removeAttribute('data-czek-open');
    }
    document.documentElement.toggleAttribute('data-czek-sidebar-open', open);
    if (!nav.czekWidth) { nav.czekWidth = new ResizeObserver(navWidth); nav.czekWidth.observe(nav); }
    if (!nav.czekWatch) {
      nav.czekWatch = new MutationObserver(() => syncSidebar(nav));
      nav.czekWatch.observe(nav, { attributes: true, subtree: true, attributeFilter: ['inert'] });
    }
  }

  function ensureBar() {
    const header = document.querySelector('header');
    if (!header) return;
    if (!header.querySelector('[data-czek-history]')) {
      const wrap = el('div', { 'data-czek-history': '' });
      const back = el('button', { type: 'button', 'data-czek-back': '', 'aria-label': T.back, title: T.back });
      const fwd = el('button', { type: 'button', 'data-czek-forward': '', 'aria-label': T.forward, title: T.forward });
      const search = el('button', { type: 'button', 'data-czek-search-menu': '', 'aria-label': T.search, title: T.search },
        iconSvg(['circle', { cx: '11', cy: '11', r: '6' }], ['path', { d: 'm16 16 4 4' }]));
      back.addEventListener('click', () => history.back());
      fwd.addEventListener('click', () => history.forward());
      search.addEventListener('click', () => document.querySelector('header button:has([data-component="keybind"])')?.click());
      wrap.append(search, back, fwd);
      const toggle = sidebarToggle();
      const anchor = toggle?.closest('[data-component="tooltip-trigger"]') || toggle;
      if (anchor) anchor.after(wrap);
      else header.querySelector('div.flex.items-center')?.append(wrap);
    }
    const center = header.querySelector('#opencode-titlebar-center') || header.querySelector(':scope > div.grid > div:nth-child(2)');
    if (center && !center.querySelector('[data-czek-bar-title]')) center.append(el('div', { 'data-czek-bar-title': '' }));
    const title = header.querySelector('[data-czek-bar-title]');
    if (title) {
      const next = folder(here().dir) || 'czek-ai';
      if (title.textContent !== next) title.textContent = next;
      if (here().dir) title.title = here().dir;
    }
  }

  const queue = initQueue({ el, tx, here });
  const review = initWorkspace({ el, tx, core, here, go, href,
    busy: id => activity.get(id) === 'running' || activity.get(id) === 'waiting' || isBusy(id, here().dir),
  });
  const trees = initWorktrees({ el, tx, here, go, href, chats: () => chats, activity });
  const tools = initWorkbench({ el, tx, here, go, href, load, review, trees, activity, chats: () => chats, core, pin, pinned });
  const threads = initThreads({ el, tx, here, tick, activity, folder, tools });
  const projectTools = el('div', { 'data-czek-project-tools': '' });
  if (trees && tools) {
    const branch = el('button', { type: 'button', title: trees.title, 'aria-label': trees.title, 'data-czek-trees': '' }, el('i', { 'aria-hidden': 'true' }));
    branch.onclick = trees.show;
    const agents = tx('Agents', 'Agenti');
    const launch = el('button', { type: 'button', title: agents + ' · Ctrl Shift J', 'aria-label': agents,
      'aria-keyshortcuts': 'Control+Shift+J', 'data-czek-agents': '' }, el('i', { 'aria-hidden': 'true' }), el('span', {}, agents));
    launch.onclick = tools.agents;
    projectTools.append(branch, launch);
  }
  const quick = initQuick({ el, tx, core, here, T, href, go, pin, pinned, review, trees, tools,
    chats: () => [...chats.filter(c => pinned.has(c.id)), ...chats.filter(c => !pinned.has(c.id))],
    activity,
    busy: id => activity.get(id) === 'running' || (!activity.has(id) && isBusy(id, here().dir)),
  });

  function tick() {
    slimContext();
    const left = document.querySelector('header > div.grid > div:first-child');
    if (left && projectTools.childElementCount && projectTools.parentElement !== left) left.append(projectTools);
    document.querySelectorAll('[data-component="sidebar-nav-desktop"], [data-component="sidebar-nav-mobile"]').forEach((nav) => {
      const root = nav.querySelector(':scope > [data-czek-chats]') || build(nav);
      syncSidebar(nav);
      fill(root);
    });
    navWidth();
    ensureBar();
    syncSessionActions();
    review.sync(); quick.sync(); queue.sync(); tools?.sync();
    const side = document.getElementById('review-panel');
    if (side && !side.querySelector(':scope > [data-czek-grip]')) grip(side);
  }

  tick();
  setInterval(() => {
    tick();
    if (location.pathname !== loadedPath || (!document.hidden && Date.now() - loadedAt > 4000)) load();
  }, 500);
  load();
}

const CHATS_CSS = require('./ocWorkspaceStyle') + worktrees.css + workbench.css + `
[data-czek-chats] { display: none; }
[data-czek-project-tools]{display:flex;align-items:center;gap:3px;flex-shrink:0;-webkit-app-region:no-drag;app-region:no-drag;margin-left:4px}
[data-czek-project-tools] button{border:0;border-radius:6px;display:inline-flex;align-items:center;gap:6px;padding:0 7px;height:28px;background:none;color:var(--text-weak);font:inherit;cursor:pointer}
[data-czek-project-tools] button:hover{background:var(--surface-base-hover);color:var(--text-strong)}
body:has([data-component="sidebar-nav-desktop"][data-czek-open]) [data-czek-project-tools]{display:none}
@media(max-width:1050px){[data-czek-project-tools] span{display:none}}
[data-czek-open] > [data-czek-chats] {
  position: absolute;
  inset: 0;
  z-index: 20;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 8px 10px;
  background: var(--v2-background-bg-deep);
  color: var(--text-base);
  font-size: 13px;
  overflow: hidden;
}
[data-component="sidebar-nav-desktop"][data-czek-open] > [data-czek-chats] {
  inset: 0 auto 0 0;
  width: 260px;
  padding-top: 44px;
}
[data-czek-chats] span, [data-czek-chats] a, [data-czek-folder] { white-space: nowrap; }
[data-czek-chats] button { font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer; }
[data-czek-chats] a { color: inherit; text-decoration: none; }
[data-czek-row] [data-czek-add-folder] { min-width: 0; flex: 1; }
[data-czek-new], [data-czek-add-folder], [data-czek-folder] {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  box-sizing: border-box;
  gap: 10px;
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  color: var(--text-strong);
}
[data-czek-new]:hover, [data-czek-add-folder]:hover {
  background: var(--surface-base-hover);
}
[data-czek-folder] span, [data-czek-new] span, [data-czek-add-folder] span {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* plus kreslený z pruhů: znak „+“ z písma neseděl ve středu */
[data-czek-new] i, [data-czek-add-folder] i, [data-czek-folder] i {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  color: var(--text-weak);
}
[data-czek-new] i {
  background: linear-gradient(currentColor, currentColor) center / 12px 1.5px no-repeat, linear-gradient(currentColor, currentColor) center / 1.5px 12px no-repeat;
}
[data-czek-add-folder] i {
  position: relative;
  width: 13px;
  height: 10px;
  margin-top: 2px;
  border: 1.5px solid currentColor;
  border-radius: 1.5px;
  box-sizing: border-box;
}
[data-czek-add-folder] i::before {
  content: '';
  position: absolute;
  top: -4px;
  left: -1.5px;
  width: 6px;
  height: 3px;
  border: 1.5px solid currentColor;
  border-bottom: 0;
  border-radius: 1.5px 1.5px 0 0;
  box-sizing: border-box;
}
[data-czek-add-folder] i::after {
  content: '+';
  position: absolute;
  right: -5px;
  bottom: -5px;
  display: grid;
  place-items: center;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--v2-background-bg-deep);
  color: var(--text-strong);
  font-size: 10px;
  line-height: 1;
}
[data-czek-folder] i {
  width: 7px;
  height: 7px;
  margin: 0 2px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(-45deg);
}
[data-czek-folder][aria-expanded="true"] i { transform: rotate(45deg); }
[data-czek-folder][aria-expanded="true"] { color: var(--text-strong); }
[data-czek-folder-head] {
  display: flex;
  align-items: center;
  width: 100%;
  height: 30px;
  border-radius: 8px;
}
[data-czek-folder-head]:is(:hover, :focus-within) { background: var(--surface-base-hover); }
[data-czek-folder-head] [data-czek-folder] {
  flex: 1;
  min-width: 0;
  width: auto;
  height: 100%;
  border-radius: 8px;
  background: transparent;
}
[data-czek-folder-head] [data-czek-folder]:hover { background: transparent; }
[data-czek-project-new] {
  display: grid;
  flex: 0 0 28px;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: 4px;
  border-radius: 6px;
  font-size: 21px !important;
  line-height: 1;
  opacity: 0;
}
[data-czek-folder-group]:hover [data-czek-project-new],
[data-czek-folder-head]:focus-within [data-czek-project-new],
[data-czek-project-new]:focus-visible { opacity: 1; }
[data-czek-project-new]:hover { background: var(--surface-base-active) !important; }
@media (hover: none) { [data-czek-project-new] { opacity: 1; } }
[data-czek-list] { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
[data-czek-list]::-webkit-scrollbar { display: none; }
[data-czek-chats] [data-czek-show-older] { display: flex; align-items: center; width: 100%; height: 28px; padding: 0 8px 0 32px; border-radius: 6px; font-size: 12px; color: var(--text-weak); }
[data-czek-chats] [data-czek-show-older]:hover { background: var(--surface-base-hover); color: var(--text-strong); }
[data-czek-list] h3 { margin: 0; padding: 8px 8px 4px; font-size: 12px; font-weight: 400; color: var(--text-weak); }
[data-czek-list] p { padding: 8px; color: var(--text-weak); }
[data-czek-folder-group] { display: flex; flex-direction: column; gap: 4px; }
[data-czek-list] a { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px 0 32px; border-radius: 6px; }
[data-czek-list] a:hover { background: var(--surface-base-hover); }
[data-czek-list] a[aria-current="page"] { background: var(--surface-base-active); color: var(--text-strong); }
[data-czek-list] a span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-czek-list] a small { flex-shrink: 0; font-size: 11px; color: var(--text-weaker); }
[data-czek-chat-row] { display: flex; align-items: center; height: 30px; flex-shrink: 0; border-radius: 6px; }
[data-czek-chat-row] a { flex: 1; min-width: 0; height: 100%; }
[data-czek-chat-row] [data-cw-state] { flex:none;display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;font:600 11px/1 system-ui;background:var(--czek-accent-weak);color:var(--text-interactive-base); }
[data-czek-chat-row] [data-cw-state=error] { color:var(--syntax-critical,#f39c90);background:color-mix(in srgb,currentColor 16%,transparent); }
[data-czek-chat-row]:has(a[aria-current="page"]) { background: var(--surface-base-active); }
[data-czek-settings-gear] {
  display: grid;
  flex: 0 0 28px; height: 28px; border-radius: 6px; font-size: 17px;
  width: 28px; padding: 0; place-items: center; color: var(--text-weak);
}
[data-czek-settings-gear]:hover { background: var(--surface-base-hover) !important; color: var(--text-strong); }
[data-czek-foot] { display: flex; align-items: center; gap: 4px; }
[data-czek-chats] [data-czek-foot] [data-czek-profile] { flex: 1; min-width: 0; }
[data-czek-sidebar-actions] [data-session-title] [data-slot="dropdown-menu-trigger"] {
  display: none !important;
}
[data-czek-chat-menu], [data-czek-chat-dialog], [data-czek-chat-status] {
  z-index: 9999; border: 1px solid var(--v2-border-border-base); border-radius: 10px;
  background: var(--surface-float-base); color: var(--text-strong); box-shadow: 0 8px 24px #0005;
}
[data-czek-chat-menu] { position: fixed; min-width: 150px; padding: 4px; }
[data-czek-chat-menu] button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 34px; padding: 7px 10px; text-align: left; border-radius: 6px; }
[data-czek-chat-menu][data-kind="project"] { min-width: 220px; padding: 6px; border-radius: 12px; }
[data-czek-chat-menu][data-kind="project"] button { min-height: 38px; padding: 0 12px; }
[data-czek-remove-icon] { flex: 0 0 16px; width: 16px; height: 16px; color: var(--text-weak); fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
[data-czek-chat-menu] button:is(:hover, :focus-visible) { background: var(--surface-base-hover); }
[data-czek-chat-dialog] { padding: 16px; max-width: min(440px, 90vw); margin: auto; }
[data-czek-chat-dialog]::backdrop { background: #0007; }
[data-czek-chat-dialog] h2 { margin-bottom: 12px; }
[data-czek-chat-dialog] input { width: 100%; border: 1px solid var(--v2-border-border-base); padding: 6px 8px; border-radius: 6px; }
[data-czek-chat-dialog] footer { display: flex; flex-direction: row-reverse; justify-content: flex-start; gap: 4px; margin-top: 12px; }
[data-czek-chat-dialog] button { padding: 6px 10px; background: var(--surface-base-hover); border-radius: 6px; }
[data-czek-chat-status] { position: fixed; bottom: 20px; right: 20px; padding: 10px; }
[data-czek-busy] { flex-shrink: 0; width: 7px; height: 7px; border-radius: 50%; background: var(--czek-accent); }
[data-czek-foot] { position: relative; flex-shrink: 0; padding-top: 6px; }
[data-czek-chats] [data-czek-profile] { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 6px; border-radius: 6px; color: var(--text-strong); }
[data-czek-chats] [data-czek-profile]:hover, [data-czek-chats] [data-czek-profile][aria-expanded="true"] { background: var(--surface-base-hover); }
[data-czek-profile] i { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--surface-raised-strong); font-style: normal; font-size: 12px; overflow: hidden; flex-shrink: 0; }
[data-czek-profile] img { width: 100%; height: 100%; object-fit: cover; }
[data-czek-profile] span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-czek-menu] {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  padding: 4px;
  background: var(--surface-float-base);
  border: 1px solid var(--v2-border-border-base);
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
}
[data-czek-menu][hidden] { display: none; }
[data-czek-chats] [data-czek-menu] button { padding: 8px 10px; border-radius: 6px; text-align: left; }
[data-czek-chats] [data-czek-menu] button:is(:hover, :focus-visible) { background: var(--surface-base-hover); color: var(--text-strong); }
[data-czek-chats] :is([data-czek-profile], [data-czek-settings-gear], [data-czek-menu] button):focus-visible {
  outline: 2px solid var(--text-strong); outline-offset: -2px;
}

/* pole promptu: preset a model v jedné řadě vedle „+“ (uživatel 10. 12.), řádek pod polem tím odpadne */
form[data-dock-surface="shell"] + [data-dock-surface="tray"][data-dock-attach="top"] { position: relative; z-index: 12; margin: -40px 52px 8px 44px !important; padding: 0 !important; background: transparent !important; border: 0 !important; box-shadow: none !important; pointer-events: none; }
form[data-dock-surface="shell"] + [data-dock-surface="tray"][data-dock-attach="top"] > div { padding: 2px 0 !important; align-items: center; }
form[data-dock-surface="shell"] + [data-dock-surface="tray"][data-dock-attach="top"] button, form[data-dock-surface="shell"] + [data-dock-surface="tray"][data-dock-attach="top"] [data-component="select"] { pointer-events: auto; }

/* panel sahá nahoru pod lištu; šířka 260 px, zavření stáhne šířku hned, bez animace, text se neořezává po znacích */
nav[data-component="sidebar-nav-desktop"] {
  top: -40px !important;
  height: calc(100% + 40px) !important;
  overflow: hidden !important;
  transition: none !important;
  animation: none !important;
}
nav[data-component="sidebar-nav-desktop"][data-czek-open] { box-shadow: inset -1px 0 0 var(--v2-border-border-base) !important; }
nav[data-component="sidebar-nav-desktop"] *, nav[data-component="sidebar-nav-mobile"], nav[data-component="sidebar-nav-mobile"] *,
[data-component="sidebar-rail"], [data-component="sidebar-rail"] *, #review-panel, #review-panel * {
  transition: none !important;
  animation: none !important;
}
html[data-czek-sidebar-open]::after {
  position: fixed;
  z-index: 50;
  inset: 0 auto 0 var(--czek-divider-x, var(--czek-nav-w, 0px));
  width: 1px;
  background: var(--v2-border-border-base);
  content: '';
  pointer-events: none;
}
html:has(body > [data-czek-settings])::after { content: none; }
header { z-index: 40 !important; }
div[style*="--main-left"] {
  --main-left: var(--czek-nav-w, 0px) !important;
  transition: none !important;
  animation: none !important;
}
header .ml-14 { margin-left: 0 !important; }
header button[aria-label="Hledat soubory"],
header button[aria-label="Search files"],
header #opencode-titlebar-center button:has([data-component="keybind"]) { display: none !important; }
header button[aria-label="Nová relace"],
header button[aria-label="New session"] { display: none !important; }
[data-czek-history] {
  display: flex; align-items: center; gap: 0; margin-left: 2px;
}
html[data-czek-sidebar-open] :is([data-czek-back], [data-czek-forward]) {
  position: fixed; z-index: 41; top: calc((var(--czek-tools-top, 48px) - 24px) / 2);
}
html[data-czek-sidebar-open] [data-czek-back] {
  left: calc(var(--czek-divider-x, 0px) - 64px);
}
html[data-czek-sidebar-open] [data-czek-forward] {
  left: calc(var(--czek-divider-x, 0px) - 36px);
}
[data-czek-history] button {
  width: 28px; height: 24px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--text-weak); cursor: pointer;
  display: grid; place-items: center;
}
[data-czek-history] button:hover { background: var(--surface-base-hover); color: var(--text-strong); }
[data-czek-back]::before, [data-czek-forward]::before {
  content: '';
  width: 7px; height: 7px;
  border-left: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
}
[data-czek-back]::before { transform: rotate(45deg); margin-left: 2px; }
[data-czek-forward]::before { transform: rotate(-135deg); margin-right: 2px; }
[data-czek-bar-title] {
  max-width: min(420px, 46vw);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 13px; font-weight: 500; color: var(--text-weak);
  pointer-events: none;
}
#opencode-titlebar-center { display: flex; justify-content: center; align-items: center; }

/* Kontext zkráceně: z mřížky jen model, limit, tokeny a využití (4.–7. položka) */
[data-czek-ctx="slim"] { gap: 16px !important; }
[data-czek-ctx="slim"] > :not(.grid):not([data-czek-more]):not([data-czek-ctx-usage]) { display: none !important; }
[data-czek-ctx="slim"] > .grid { grid-template-columns: 1fr 1fr; }
[data-czek-ctx="slim"] > .grid > :not(:nth-child(n+4):nth-child(-n+7)) { display: none; }
[data-czek-ctx="slim"] > .grid > :nth-child(4) { grid-column: 1 / -1; }
[data-czek-more] { align-self: flex-start; padding: 6px 12px; border: 1px solid var(--v2-border-border-base); border-radius: 6px; background: transparent; color: var(--text-base); font-size: 12px; cursor: pointer; }
[data-czek-more]:hover { background: var(--surface-base-hover); color: var(--text-strong); }

/* pravý panel (Recenze, Kontext): poloviční šířka. „width: auto“ má OpenCode jen u otevřeného panelu s recenzí */
@media (min-width: 768px) {
  /* 370 px = nejmíň, kam se vejde lišta recenze (Git změny, Jednotný/Rozdělit, Rozbalit vše) */
  #review-panel[style*="width: auto"] { flex: 0 0 var(--czek-side-w, clamp(370px, 31%, 480px)) !important; }
  div:has(+ #review-panel[style*="width: auto"]) { flex: 1 1 0% !important; width: auto !important; min-width: 0; }
  div:has(+ #review-panel[style*="width: auto"]) [data-component="resize-handle"][data-direction="horizontal"] { display: none; }
  #review-panel[style*="width: auto"] > [data-czek-grip] { position: absolute; top: 0; bottom: 0; left: 0; z-index: 30; width: 6px; cursor: col-resize; touch-action: none; }
  #review-panel > [data-czek-grip]:hover { background: var(--czek-accent-weak); }
}
`;

const chatsScript = (lang) => `(${page})(${JSON.stringify(TEXT[lang] || TEXT.cs)},
  (${workspaceCore})(${internal}), ${installWorkspace}, ${installQuick}, ${installQueue}, ${worktrees.installWorktrees}, ${workbench.script}, ${threadList});`;

module.exports = { CHATS_CSS, chatsScript };
