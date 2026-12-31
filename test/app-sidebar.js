"use strict";
// CELÁ appka: levý panel (pořadí záložek, plus, jméno a fotka profilu) a video v pravém panelu u Kontextu.
//   OPENCODE_BIN=<opencode> node test/app-sidebar.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const cdp = require("./app-cdp");

const root = path.join(__dirname, "..");
const base = fs.realpathSync.native(
  fs.mkdtempSync(path.join(os.tmpdir(), "zd-sidebar-")),
);
const x = (n) => {
  const d = path.join(base, n);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const ud = x("userdata");
const project = x("projekt");
const emptyProject = x("novy-projekt");
const shots = process.env.SHOTS || base;
const CDP = Number(process.env.SIDEBAR_CDP_PORT) || 9377;
const OC_PORT = Number(process.env.SIDEBAR_OC_PORT) || 4377;
const OC = `127.0.0.1:${OC_PORT}`;
fs.writeFileSync(
  path.join(ud, "settings.json"),
  JSON.stringify({
    router: "zdarma",
    lang: "cs",
    providers: {},
    wizardDone: true,
  }),
);
const env = {
  ...process.env,
  ZDARMA_USER_DATA: ud,
  XDG_CONFIG_HOME: x("config"),
  XDG_DATA_HOME: x("data"),
  XDG_STATE_HOME: x("state"),
  XDG_CACHE_HOME: x("cache"),
  ZDARMA_OC_PORT: String(OC_PORT),
  ZDARMA_HIDDEN: "1",
  ZDARMA_SKIP_NET: "1",
  CZEK_NO_AUTO_UPDATE: "1",
  CZEK_KEYS_FILE: path.join(base, "keys.json"),
};
delete env.OPENCODE_CONFIG_DIR;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (js) => cdp.evaluate(CDP, OC, js);
const until = async (js, label, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    const v = await ev(js).catch(() => null);
    if (v) return v;
    await wait(500);
  }
  throw new Error("nedočkal jsem se: " + label);
};

(async () => {
  const child = spawn(
    require("electron"),
    require("./electron-args").srcArgs([
      ".",
      "--password-store=basic",
      `--remote-debugging-port=${CDP}`,
    ]),
    { cwd: root, env, stdio: "ignore" },
  );
  try {
    await until(
      '!!window.__czekOpenSettings && !!document.querySelector("[data-czek-profile]")',
      "okno OpenCode",
      360,
    );
    const heading = await ev(
      'document.querySelector("[data-czek-list] h3")?.textContent',
    );
    assert.strictEqual(
      heading,
      "Projekty",
      "projekty a chaty v jednom seznamu",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-add-folder]")'),
      true,
      "tlačítko pro přidání projektu",
    );
    assert.strictEqual(
      await ev(
        'document.querySelector("[data-czek-add-folder] span")?.textContent',
      ),
      "Přidat projekt",
      "tlačítko používá název projektu",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-search]")'),
      false,
      "hledání není tlačítkem v postranním panelu",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-nav-settings]")'),
      false,
      "nastavení není tlačítkem v postranním panelu",
    );
    const gear = await ev(`(() => {
      const button = document.querySelector('[data-czek-settings-gear]');
      return button && { label: button.getAttribute('aria-label'), visible: getComputedStyle(button).display !== 'none', icon: !!button.querySelector('svg') };
    })()`);
    assert.deepStrictEqual(
      gear,
      { label: "Nastavení", visible: true, icon: true },
      "ozubené kolečko nastavení je vždy zobrazené u profilu",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-context]")'),
      false,
      "ikona kontextu není vedle profilu",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-tabs]")'),
      false,
      "bez přepínače Složky | Chaty",
    );
    assert.strictEqual(
      await ev('!!document.querySelector("[data-czek-open-folder]")'),
      false,
      "bez tlačítka Otevřít složku",
    );
    assert.strictEqual(
      await ev(
        'getComputedStyle(document.querySelector("[data-czek-foot]")).borderTopWidth',
      ),
      "0px",
      "bez čáry nad profilem",
    );
    const user = os.userInfo().username;
    await until(
      `document.querySelector("[data-czek-profile] span").textContent === ${JSON.stringify(user)}`,
      "jméno účtu počítače",
    );
    // fotku má jen účet, který si ji nastavil
    const { picture } = await require("../src/profile").profile({});
    if (picture)
      await until(
        '!!document.querySelector("[data-czek-profile] img")',
        "fotka účtu",
      );
    console.log("profil:", user, "fotka:", !!picture);

    await ev('document.querySelector("[data-czek-settings-gear]").click()');
    await until(
      '!!document.querySelector("[data-profile-name]")',
      "pole pro jméno",
    );
    await ev(
      '(() => { const i = document.querySelector("[data-profile-name]"); i.value = "Testovací Jméno"; i.nextElementSibling.click(); })()',
    );
    await until(
      'document.querySelector("[data-czek-profile] span").textContent === "Testovací Jméno"',
      "vlastní jméno",
    );
    await ev(
      'document.querySelector("[data-czek-settings] [data-back]").click()',
    );
    console.log("vlastní jméno se projevilo");

    const made = await fetch(
      `http://${OC}/session?directory=${encodeURIComponent(project)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Zkouška" }),
      },
    ).then((r) => r.json());
    await fetch(
      `http://${OC}/session/${made.id}/message?directory=${encodeURIComponent(project)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          noReply: true,
          parts: [{ type: "text", text: "ahoj" }],
        }),
      },
    );
    await ev(
      `location.href = '/${Buffer.from(project).toString("base64url")}/session/${made.id}'; 1`,
    );
    await wait(3000);
    let where = null;
    for (let i = 0; i < 30 && !where; i++) {
      await ev(
        `(() => { if (document.querySelector('#review-panel .scroll-view__viewport > div > div.grid')) return; const c = [...document.querySelectorAll('button,[role=tab]')].find((b) => /^\\s*(Context|Kontext)\\s*$/i.test(b.innerText) || /(con|kon)text/i.test(b.getAttribute('aria-label') || '')); c?.click(); })()`,
      ).catch(() => {});
      await wait(1500);
      where = await ev(
        `(() => { const v = document.querySelector('[data-czek-video]'); const p = document.getElementById('review-panel'); if (!v || !p || getComputedStyle(v).display === 'none') return null; const a = v.getBoundingClientRect(), b = p.getBoundingClientRect(); return { video: [a.left, a.top, a.right, a.bottom].map(Math.round), panel: [b.left, b.top, b.right, b.bottom].map(Math.round) }; })()`,
      ).catch(() => null);
    }
    await cdp.shot(CDP, OC, path.join(shots, "sidebar.png")).catch(() => {});
    if (!where)
      console.log(
        "stránka:",
        await ev(
          `JSON.stringify({ panel: !!document.getElementById('review-panel'), buttons: [...document.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label')) })`,
        ),
      );
    assert.ok(where, "video je vidět v pravém panelu");
    console.log("video:", JSON.stringify(where));
    assert.ok(
      where.video[0] >= where.panel[0] &&
        where.video[2] <= where.panel[2] &&
        where.video[3] <= where.panel[3],
      "video leží uvnitř pravého panelu",
    );
    // otevřít levý panel a vyfotit
    // v okně užším než 1024 px (i zvětšení Windows 150 %) otevírá totéž tlačítko mobilní podobu panelu
    const OPEN = `[...document.querySelectorAll('[data-component="sidebar-nav-desktop"][data-czek-open], [data-component="sidebar-nav-mobile"][data-czek-open]')].some((n) => { const r = n.getBoundingClientRect(); return r.width > 150 && r.left >= 0 && getComputedStyle(n).visibility !== 'hidden'; })`;
    // macOS má semafor vlevo, tlačítko panelu není na 31,26
    const TOGGLE = `(() => { const b = [...document.querySelectorAll('header button')].find((n) => /sidebar|panel|postrann/i.test(n.getAttribute('aria-label') || n.title || '')); if (b) { b.click(); return true; } const hit = document.elementFromPoint(110, 26); hit?.closest('button')?.click(); return !!hit; })()`;
    if (!(await ev(OPEN))) await ev(TOGGLE);
    await until(OPEN, "levý panel", 20);
    await wait(1500);
    const BAR = `(() => {
      const title = document.querySelector('[data-czek-bar-title]');
      const chatTitle = document.querySelector('[data-session-title]');
      const header = document.querySelector('header');
      const chat = document.querySelector('main.bg-background-base');
      const search = document.querySelector('header button:has([data-component="keybind"])');
      const searchMenu = document.querySelector('[data-czek-search-menu]');
      const neu = [...document.querySelectorAll('header button')].find((b) => /nová relace|new session/i.test(b.getAttribute('aria-label') || ''));
      const sidebarToggle = [...document.querySelectorAll('header button')].find((b) => /postranní panel|sidebar/i.test(b.getAttribute('aria-label') || b.title || ''));
      const back = document.querySelector('[data-czek-back]');
      const forward = document.querySelector('[data-czek-forward]');
      const history = document.querySelector('[data-czek-history]');
      const nav = document.querySelector('[data-component="sidebar-nav-desktop"]');
      const rect = (node) => {
        const r = node?.getBoundingClientRect();
        return r && { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
      };
      return {
        title: title?.textContent || '',
        chatTitle: chatTitle?.textContent?.trim() || '',
        projectRight: title ? Math.round(title.getBoundingClientRect().right) : null,
        chatLeft: chatTitle ? Math.round(chatTitle.getBoundingClientRect().left) : null,
        headerRule: header && {
          image: getComputedStyle(header).backgroundImage,
          size: getComputedStyle(header).backgroundSize,
          borderWidth: getComputedStyle(header).borderBottomWidth,
        },
        chatTopRule: chat && {
          width: getComputedStyle(chat).borderTopWidth,
          style: getComputedStyle(chat).borderTopStyle,
          rectTop: Math.round(chat.getBoundingClientRect().top),
          rect: rect(chat),
        },
        searchHidden: !search || getComputedStyle(search).display === 'none',
        searchMenu: searchMenu && { label: searchMenu.getAttribute('aria-label'), visible: getComputedStyle(searchMenu).display !== 'none' },
        newHidden: !neu || getComputedStyle(neu).display === 'none',
        back: !!back,
        backRect: rect(back),
        searchRect: rect(searchMenu),
        forwardRect: rect(forward),
        historyRect: rect(history),
        toggleRect: rect(sidebarToggle),
        toggleLabel: sidebarToggle?.getAttribute('aria-label') || sidebarToggle?.title || '',
        safeLeft: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--czek-tl')) || 0,
        headerRect: rect(header),
        navW: nav ? Math.round(nav.getBoundingClientRect().width) : 0,
        navLeft: nav ? Math.round(nav.getBoundingClientRect().left) : 0,
        navRight: nav ? Math.round(nav.getBoundingClientRect().right) : 0,
        navTop: nav ? Math.round(nav.getBoundingClientRect().top) : null,
      };
    })()`;
    const openBar = await ev(BAR);
    assert.strictEqual(
      openBar.title,
      "projekt",
      "v liště je složka projektu: " + JSON.stringify(openBar),
    );
    assert.ok(
      !openBar.headerRule.image.includes("linear-gradient") &&
        openBar.headerRule.borderWidth === "0px" &&
        openBar.chatTopRule.width === "1px" &&
        openBar.chatTopRule.style === "solid" &&
        openBar.chatTopRule.rect.left === openBar.navRight,
      "jediný oddělovač kreslí okraj chatu až za sidebar-em: " +
        JSON.stringify({
          header: openBar.headerRule,
          chat: openBar.chatTopRule,
          sidebarRight: openBar.navRight,
        }),
    );
    assert.ok(
      openBar.chatTitle && openBar.chatLeft >= openBar.projectRight,
      "název chatu je vedle názvu projektu v horní liště: " +
        JSON.stringify(openBar),
    );
    assert.deepStrictEqual(
      openBar.searchMenu,
      { label: "Hledat", visible: true },
      "hledání je viditelné jako ikona v horní liště",
    );
    assert.ok(
      openBar.searchHidden &&
        openBar.back &&
        openBar.navW > 200 &&
        openBar.navW < 300 &&
        openBar.navTop <= 1,
      "lišta a užší panel: " + JSON.stringify(openBar),
    );
    assert.ok(
      openBar.searchRect.left >= openBar.toggleRect.right + 6 &&
        openBar.searchRect.left <= openBar.toggleRect.right + 12,
      "hledání zůstává hned vedle tlačítka sidebaru: " +
        JSON.stringify(openBar),
    );
    assert.ok(
      openBar.searchRect.left >= openBar.navLeft &&
        openBar.searchRect.right <= openBar.navRight &&
        openBar.navRight - openBar.forwardRect.right >= 6 &&
        openBar.navRight - openBar.forwardRect.right <= 10,
      "hledání a historie zůstávají uvnitř horní lišty sidebaru: " +
        JSON.stringify(openBar),
    );
    assert.ok(
      openBar.backRect.top >= openBar.headerRect.top &&
        openBar.forwardRect.bottom <= openBar.headerRect.bottom,
      "historie zůstává uvnitř topbaru: " + JSON.stringify(openBar),
    );
    assert.ok(
      openBar.searchRect.left < openBar.backRect.left &&
        openBar.searchRect.right <= openBar.backRect.left &&
        openBar.backRect.left < openBar.forwardRect.left &&
        openBar.backRect.right <= openBar.forwardRect.left,
      "ikony jsou v pořadí hledání, zpět, vpřed: " + JSON.stringify(openBar),
    );
    const sidebarStyle = await ev(`(() => {
      const nav = document.querySelector('[data-component="sidebar-nav-desktop"]');
      const layout = document.querySelector('div[style*="--main-left"]');
      const divider = getComputedStyle(document.documentElement, '::after');
      const rect = nav.getBoundingClientRect();
      const motion = (node) => {
        const style = getComputedStyle(node);
        return { transition: style.transitionDuration, animation: style.animationName };
      };
      return {
        open: document.documentElement.hasAttribute('data-czek-sidebar-open'),
        divider: { position: divider.position, left: divider.left, top: divider.top, bottom: divider.bottom, width: divider.width },
        navRight: rect.right,
        navMotion: motion(nav),
        layoutMotion: layout && motion(layout),
      };
    })()`);
    assert.strictEqual(
      sidebarStyle.open,
      true,
      "oddělovač se zobrazuje jen s otevřeným panelem",
    );
    assert.deepStrictEqual(
      sidebarStyle.divider,
      {
        position: "fixed",
        left: `${sidebarStyle.navRight}px`,
        top: "0px",
        bottom: "0px",
        width: "1px",
      },
      "oddělovač mezi panelem a chatem vede přes celou výšku okna",
    );
    await ev('document.querySelector("[data-czek-settings-gear]").click()');
    await until('!!document.querySelector("[data-czek-settings]")', "nastavení při otevřeném sidebaru");
    assert.strictEqual(
      await ev(`getComputedStyle(document.documentElement, "::after").content`),
      "none",
      "oddělovač sidebaru se nad otevřeným nastavením nezobrazuje",
    );
    await ev('document.querySelector("[data-czek-settings] [data-back]").click()');
    await until('!document.querySelector("[data-czek-settings]")', "zavření nastavení");
    assert.notStrictEqual(
      await ev(`getComputedStyle(document.documentElement, "::after").content`),
      "none",
      "oddělovač se po zavření nastavení vrátí",
    );
    assert.deepStrictEqual(
      sidebarStyle.navMotion,
      { transition: "0s", animation: "none" },
      "postranní panel se neanimuje",
    );
    assert.deepStrictEqual(
      sidebarStyle.layoutMotion,
      { transition: "0s", animation: "none" },
      "rozložení chatu se při otevření panelu neanimuje",
    );
    await ev(TOGGLE);
    await until(`!(${OPEN})`, "zavřený levý panel", 20);
    await until(
      `parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--czek-nav-w')) === 0`,
      "šířka zavřeného panelu",
      20,
    );
    assert.strictEqual(
      await ev(`getComputedStyle(document.documentElement, '::after').content`),
      "none",
      "oddělovač se při zavření panelu skryje",
    );
    const closedHistory = await ev(`(() => {
      const history = document.querySelector('[data-czek-history]').getBoundingClientRect();
      const toggle = [...document.querySelectorAll('header button')].find((b) => /postranní panel|sidebar/i.test(b.getAttribute('aria-label') || b.title || ''))?.getBoundingClientRect();
      const safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--czek-tl')) || 0;
      return { left: Math.round(history.left), toggleRight: Math.round(toggle?.right || 0), safe };
    })()`);
    assert.ok(
      closedHistory.left >= closedHistory.toggleRight + 6 &&
        closedHistory.left <= closedHistory.toggleRight + 12 &&
        closedHistory.left >= closedHistory.safe,
      "ikony se zavřeným panelem začínají za tlačítkem sidebaru: " +
        JSON.stringify(closedHistory),
    );
    await ev(TOGGLE);
    await until(OPEN, "znovu otevřený levý panel", 20);
    const searchAction = await ev(`(() => {
      const native = document.querySelector('header button:has([data-component="keybind"])');
      const icon = document.querySelector('[data-czek-search-menu]');
      if (!native || !icon) return false;
      let opened = false;
      native.addEventListener('click', event => { opened = true; event.stopImmediatePropagation(); }, { capture: true, once: true });
      icon.click();
      return opened;
    })()`);
    assert.strictEqual(
      searchAction,
      true,
      "ikona Hledat v liště spustí původní hledání",
    );

    const saved = await ev(
      `window.__ZDARMA__.projectFolders('add', { directory: ${JSON.stringify(emptyProject)} })`,
    );
    assert.ok(saved?.ok, "přidání prázdného projektu přes hlavní proces");
    const hasProject = `(() => [...document.querySelectorAll('[data-czek-folder-group]')].some((g) => g.getAttribute('data-dir') === ${JSON.stringify(fs.realpathSync(emptyProject))}))()`;
    await until(hasProject, "prázdný projekt v sidebaru");
    const header = `[...document.querySelectorAll('[data-czek-folder-group]')].find((g) => g.getAttribute('data-dir') === ${JSON.stringify(fs.realpathSync(emptyProject))})`;
    const projectRow = await ev(`(() => {
      const group = ${header};
      const row = group?.querySelector('[data-czek-folder-head]');
      const addAgent = group?.querySelector('[data-czek-project-new]');
      row?.querySelector('[data-czek-folder]')?.focus();
      return {
        title: addAgent?.title,
        plusOpacity: addAgent && getComputedStyle(addAgent).opacity,
        rowBackground: row && getComputedStyle(row).backgroundColor,
      };
    })()`);
    assert.strictEqual(
      projectRow.title,
      `Nový agent v ${path.basename(emptyProject)}`,
      "plus zakládá chat v projektu",
    );
    assert.strictEqual(
      projectRow.plusOpacity,
      "1",
      "plus se objeví při zaměření řádku",
    );
    assert.notStrictEqual(
      projectRow.rowBackground,
      "rgba(0, 0, 0, 0)",
      "zvýrazní se celý řádek projektu",
    );

    const projectChat = await fetch(
      `http://${OC}/session?directory=${encodeURIComponent(fs.realpathSync(emptyProject))}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Chat projektu" }),
      },
    ).then((r) => r.json());
    const projectMenuProbe = await ev(`(() => {
      const group = ${header};
      const row = group?.querySelector('[data-czek-folder-head]');
      if (!row) return { group: !!group, row: false, route: location.pathname };
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 240, clientY: 260 });
      const dispatched = row.dispatchEvent(event);
      return { group: true, row: true, prevented: event.defaultPrevented, dispatched, buttons: document.querySelectorAll('[data-czek-chat-menu] button').length };
    })()`);
    assert.deepStrictEqual(
      projectMenuProbe,
      {
        group: true,
        row: true,
        prevented: true,
        dispatched: false,
        buttons: 1,
      },
      "pravé kliknutí otevře nabídku projektu",
    );
    await until(
      'document.querySelectorAll("[data-czek-chat-menu] button").length === 1',
      "nabídka projektu",
    );
    const menuItem = await ev(`(() => {
      const menu = document.querySelector('[data-czek-chat-menu]');
      const button = menu?.querySelector('button');
      return {
        label: button?.textContent,
        icon: !!button?.querySelector('[data-czek-remove-icon]'),
        width: getComputedStyle(menu).minWidth,
        radius: getComputedStyle(menu).borderRadius,
      };
    })()`);
    assert.deepStrictEqual(
      menuItem,
      {
        label: "Odebrat z postranního panelu",
        icon: true,
        width: "220px",
        radius: "12px",
      },
      "nabídka obsahuje pouze bezpečné odebrání ze sidebaru",
    );
    await cdp
      .shot(CDP, OC, path.join(shots, "project-menu.png"))
      .catch(() => {});
    await ev('document.querySelector("[data-czek-chat-menu] button").click()');
    await until(
      `![...document.querySelectorAll('[data-czek-folder-group]')].some((g) => g.getAttribute('data-dir') === ${JSON.stringify(fs.realpathSync(emptyProject))})`,
      "skrytý projekt",
    );
    assert.ok(
      fs.existsSync(emptyProject),
      "odebrání ze seznamu zachová soubory projektu",
    );
    const remaining = await fetch(
      `http://${OC}/experimental/session?roots=true&limit=2000&directory=${encodeURIComponent(fs.realpathSync(emptyProject))}`,
    ).then((r) => r.json());
    assert.ok(
      Array.isArray(remaining) &&
        remaining.some((chat) => chat.id === projectChat.id),
      "odebrání zachová chat projektu",
    );
    const restored = await ev(
      `window.__ZDARMA__.projectFolders('add', { directory: ${JSON.stringify(emptyProject)} })`,
    );
    assert.ok(restored?.ok, "projekt jde znovu přidat");
    await until(hasProject, "znovu přidaný projekt");
    assert.ok(
      fs.existsSync(emptyProject),
      "znovu přidaná složka stále existuje",
    );

    await ev(TOGGLE);
    await until("!(" + OPEN + ")", "zavřený levý panel", 20);
    await wait(250);
    const closedBar = await ev(BAR);
    assert.ok(
      closedBar.title &&
        closedBar.searchHidden &&
        closedBar.newHidden &&
        closedBar.back &&
        closedBar.navW < 8,
      "lišta se zavřeným panelem: " + JSON.stringify(closedBar),
    );
    await ev(TOGGLE);
    await until(OPEN, "levý panel znovu", 20);
    const hoverPoint = await ev(`(() => {
      const row = ${header}?.querySelector('[data-czek-folder-head]');
      const r = row?.getBoundingClientRect();
      return r && { x: r.left + 16, y: r.top + r.height / 2 };
    })()`);
    const page = await cdp.page(CDP, OC);
    assert.ok(
      hoverPoint && page,
      "řádek projektu je viditelný pro vizuální kontrolu",
    );
    await cdp.call(page, "Input.dispatchMouseEvent", {
      ...hoverPoint,
      type: "mouseMoved",
    });
    await wait(100);
    const hoverState = await ev(`(() => {
      const group = ${header};
      const row = group?.querySelector('[data-czek-folder-head]');
      const addAgent = group?.querySelector('[data-czek-project-new]');
      return { plusOpacity: addAgent && getComputedStyle(addAgent).opacity, background: row && getComputedStyle(row).backgroundColor };
    })()`);
    assert.strictEqual(
      hoverState.plusOpacity,
      "1",
      "plus se zobrazí při najetí",
    );
    assert.notStrictEqual(
      hoverState.background,
      "rgba(0, 0, 0, 0)",
      "při najetí se zvýrazní celý řádek",
    );
    await cdp
      .shot(CDP, OC, path.join(shots, "sidebar-hover.png"))
      .catch(() => {});
    await ev(`(() => {
      const group = ${header};
      if (!group?.querySelector('[data-czek-chat-row]')) group?.querySelector('[data-czek-folder]')?.click();
    })()`);
    await until(
      `${header}?.querySelector('[data-czek-chat-row] a')`,
      "chat v projektu",
    );
    const chatRow = await ev(`(() => {
      const group = ${header};
      const folder = group?.querySelector('[data-czek-folder-head]');
      const row = group?.querySelector('[data-czek-chat-row]');
      const link = row?.querySelector('a');
      const folderHeight = folder?.getBoundingClientRect().height;
      const chatGap = row?.getBoundingClientRect().top - folder?.getBoundingClientRect().bottom;
      return {
        newChatHeight: document.querySelector('[data-czek-new]')?.getBoundingClientRect().height,
        addProjectHeight: document.querySelector('[data-czek-add-folder]')?.getBoundingClientRect().height,
        rowHeight: row?.getBoundingClientRect().height,
        folderHeight,
        chatGap,
        hasOptions: !!row?.querySelector('[data-czek-chat-options]'),
        timestampVisibility: link && getComputedStyle(link.querySelector('small')).visibility,
      };
    })()`);
    assert.strictEqual(
      chatRow.folderHeight,
      chatRow.newChatHeight,
      "řádek projektu odpovídá výšce tlačítka Nový chat",
    );
    assert.strictEqual(
      chatRow.folderHeight,
      chatRow.addProjectHeight,
      "řádek projektu odpovídá výšce tlačítka Přidat projekt",
    );
    assert.strictEqual(
      chatRow.rowHeight,
      chatRow.folderHeight,
      "chat pod projektem má stejnou výšku jako řádek projektu",
    );
    assert.strictEqual(
      chatRow.chatGap,
      4,
      "mezi řádkem projektu a chatem jsou 4 px",
    );
    assert.strictEqual(
      chatRow.hasOptions,
      false,
      "chat vedle sebe nemá tlačítko se třemi tečkami",
    );
    assert.strictEqual(
      chatRow.timestampVisibility,
      "visible",
      "čas chatu je vidět i před najetím",
    );
    const chatPoint = await ev(`(() => {
      const row = ${header}?.querySelector('[data-czek-chat-row]');
      const r = row?.getBoundingClientRect();
      return r && { x: r.left + 20, y: r.top + r.height / 2 };
    })()`);
    assert.ok(chatPoint, "řádek chatu je viditelný");
    await cdp.call(page, "Input.dispatchMouseEvent", {
      ...chatPoint,
      type: "mouseMoved",
    });
    await wait(100);
    const hoverTimestamp = await ev(`(() => {
      const group = ${header};
      const time = group?.querySelector('[data-czek-chat-row] a small');
      return time && { visibility: getComputedStyle(time).visibility, text: time.textContent };
    })()`);
    assert.strictEqual(
      hoverTimestamp?.visibility,
      "visible",
      "čas zůstane vidět při najetí na chat",
    );
    assert.ok(hoverTimestamp.text, "chat zobrazuje čas aktualizace");
    const contextMenuProbe = await ev(`(() => {
      const row = ${header}?.querySelector('[data-czek-chat-row]');
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 240, clientY: 260 });
      row?.dispatchEvent(event);
      return { prevented: event.defaultPrevented, items: Array.from(document.querySelectorAll('[data-czek-chat-menu] button'), b => b.textContent) };
    })()`);
    assert.ok(contextMenuProbe.prevented, "pravé kliknutí otevře vlastní nabídku");
    for (const label of ["Přejmenovat", "Připnout", "Označit jako nepřečtené", "Odložit na hodinu", "Vyřídit", "Exportovat", "Archivovat", "Smazat…"]) {
      assert.ok(contextMenuProbe.items.includes(label), "akce chatu „" + label + "“");
    }
    await ev(
      'document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))',
    );
    const keyboardMenuProbe = await ev(`(() => {
      const link = ${header}?.querySelector('[data-czek-chat-row] a');
      const event = new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true });
      link?.dispatchEvent(event);
      return { prevented: event.defaultPrevented, visible: !document.querySelector('[data-czek-chat-menu]').hidden };
    })()`);
    assert.deepStrictEqual(
      keyboardMenuProbe,
      { prevented: true, visible: true },
      "nabídka akcí jde otevřít klávesou kontextového menu",
    );
    await ev(
      'document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))',
    );
    await cdp
      .shot(CDP, OC, path.join(shots, "sidebar-chat-hover.png"))
      .catch(() => {});
    const plusPoint = await ev(`(() => {
      const button = ${header}?.querySelector('[data-czek-project-new]');
      const r = button?.getBoundingClientRect();
      return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    assert.ok(plusPoint, "tlačítko plus je viditelné při najetí");
    await cdp.call(page, "Input.dispatchMouseEvent", {
      ...plusPoint,
      type: "mouseMoved",
    });
    await wait(100);
    const plusHover = await ev(`(() => {
      const button = ${header}?.querySelector('[data-czek-project-new]');
      return { title: button?.title, background: button && getComputedStyle(button).backgroundColor };
    })()`);
    assert.strictEqual(
      plusHover.title,
      `Nový agent v ${path.basename(emptyProject)}`,
      "tooltip plusu určuje projekt",
    );
    assert.notStrictEqual(
      plusHover.background,
      "rgba(0, 0, 0, 0)",
      "tlačítko plus dostane vlastní hover stav",
    );
    await cdp
      .shot(CDP, OC, path.join(shots, "sidebar-plus-hover.png"))
      .catch(() => {});
    await cdp
      .shot(CDP, OC, path.join(shots, "sidebar-left.png"))
      .catch(() => {});
    const projectRoute = `/${Buffer.from(fs.realpathSync(emptyProject)).toString("base64url")}/session`;
    await ev(
      `(() => ${header}?.querySelector('[data-czek-project-new]')?.click())()`,
    );
    await until(
      `location.pathname.startsWith(${JSON.stringify(projectRoute)})`,
      "nový chat v projektu",
    );
    console.log("app-sidebar OK, snímek", path.join(shots, "sidebar.png"));
  } finally {
    try {
      execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
        stdio: "ignore",
      });
    } catch {
      child.kill();
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
