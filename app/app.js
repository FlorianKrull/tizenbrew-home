/* TizenBrew Home: Oberfläche.
 *
 * Läuft im Fenster von TizenBrew (Chromium 56 auf Tizen 4), deshalb nur ES5.
 * Apps startet der Hintergrunddienst (service/service.js, Port 8082).
 * TizenBrew-Module wie TizenTube startet die Seite über TizenBrews eigenen
 * WebSocket (Port 8081), genauso wie TizenBrews Modulliste.
 *
 * Zwei Ansichten: "home" (eine Reihe Favoriten über dem Foto) und "all"
 * (alle Apps und Module, Einstellungen, Bildnachweis).
 */
(function () {
  'use strict';

  var SERVICE_URL = 'http://127.0.0.1:8082';
  var TIZENBREW_WS_URL = 'ws://127.0.0.1:8081';
  var TIZENBREW_UI_PORT = '8081';
  var STORAGE_KEY = 'tizenbrew-home.v2';
  var STAGE_WIDTH_PX = 1920;
  var STAGE_HEIGHT_PX = 1080;
  var HOME_VIEWPORT_WIDTH_PX = 1728;
  var ALL_VIEWPORT_HEIGHT_PX = 900;
  var ALL_SCROLL_MARGIN_PX = 90;
  var ALL_GROUP_TITLE_SPACE_PX = 70;
  var SERVICE_RETRY_COUNT = 15;
  var SERVICE_RETRY_DELAY_MS = 700;
  var LONG_PRESS_REPEAT_COUNT = 2;
  var MISSING_KEYUP_TIMEOUT_MS = 700;
  var CLOCK_INTERVAL_MS = 10000;
  var TOAST_DURATION_MS = 3500;
  var SAME_ROW_TOLERANCE_PX = 24;

  // Winterbild von November bis März (Monate 0-basiert).
  var WINTER_MONTHS = [10, 11, 0, 1, 2];
  var WALLPAPER_SUMMER = 'img/summer.jpg';
  var WALLPAPER_WINTER = 'img/winter.jpg';
  var PHOTO_CREDIT = 'Fotos: Isar zwischen Wallgau und Vorderriß, Miosta, CC BY 4.0, Wikimedia Commons';

  // TizenBrews WebSocket-Ereignisse (tizenbrew-ui/src/components/WebSocketClient.js)
  var TB_EVENT_GET_MODULES = 4;
  var TB_EVENT_LAUNCH_MODULE = 5;

  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13,
    BACK: 10009, ESCAPE: 27, BACKSPACE: 8, RED: 403, MENU_PREVIEW: 77 /* m */
  };

  var ALL_APPS_KEY = 'act:all';
  var TIZENTUBE_PATTERN = /tizentube/i;

  // Markenkacheln. Reihenfolge = Reihenfolge der ersten Favoriten.
  var BRANDS = [
    { id: 'magenta', label: 'MagentaTV', match: /magenta/i },
    { id: 'youtube', label: 'YouTube', match: /^youtube$|tizentube/i },
    { id: 'prime', label: 'Prime Video', match: /prime video|amazon/i },
    { id: 'netflix', label: 'Netflix', match: /netflix/i }
  ];

  var DEMO_APPS = [
    { id: 'demo.magenta', name: 'MagentaTV', icon: null },
    { id: 'demo.youtube', name: 'YouTube', icon: null },
    { id: 'demo.prime', name: 'Prime Video', icon: null },
    { id: 'demo.netflix', name: 'Netflix', icon: null },
    { id: 'demo.ard', name: 'ARD Mediathek', icon: null },
    { id: 'demo.browser', name: 'Internet', icon: null }
  ];
  var DEMO_MODULES = [
    { fullName: 'npm/@foxreis/tizentube', appName: 'TizenTube', packageType: 'mods', appPath: '#', keys: [] }
  ];

  var WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

  var isPreview = location.port !== TIZENBREW_UI_PORT;

  var state = {
    view: 'home',
    apps: [],
    modules: [],
    appsLoaded: false,
    modulesLoaded: false,
    settings: loadSettings(),
    focusKey: null,
    hasNavigated: false, // bis zum ersten Tastendruck immer die erste Kachel fokussieren
    homeOffset: 0,
    allOffset: 0,
    menu: null,          // { title, items: [{ label, run }], index }
    movingKey: null,
    status: ''
  };

  var press = { holding: false, repeats: 0, longFired: false, timer: null };
  var tbSocket = null;
  var toastTimer = null;

  /* ---------- Einstellungen ---------- */

  function loadSettings() {
    var fallback = { favorites: [], hidden: [], customized: false };
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !saved.favorites) return fallback;
      return { favorites: saved.favorites, hidden: saved.hidden || [], customized: !!saved.customized };
    } catch (e) {
      return fallback;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
    } catch (e) { /* Speicher voll oder gesperrt: Änderungen gelten bis zum Neustart. */ }
  }

  function markCustomized() {
    state.settings.customized = true;
    saveSettings();
  }

  /* ---------- Hilfsfunktionen ---------- */

  function indexOf(list, value) {
    for (var i = 0; i < list.length; i++) if (list[i] === value) return i;
    return -1;
  }

  function without(list, value) {
    var result = [];
    for (var i = 0; i < list.length; i++) if (list[i] !== value) result.push(list[i]);
    return result;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function img(src, className) {
    var node = document.createElement('img');
    node.alt = '';
    node.className = className;
    node.src = src;
    return node;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function getJson(path) {
    return fetch(SERVICE_URL + path).then(function (res) { return res.json(); });
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function translate(node, axis, px) {
    var value = axis === 'x' ? 'translateX(' + px + 'px)' : 'translateY(' + px + 'px)';
    node.style.webkitTransform = value;
    node.style.transform = value;
  }

  /* ---------- Einträge ---------- */

  function appKey(app) { return 'app:' + app.id; }
  function moduleKey(mod) { return 'mod:' + mod.fullName; }

  function brandFor(name) {
    for (var i = 0; i < BRANDS.length; i++) if (BRANDS[i].match.test(name)) return BRANDS[i];
    return null;
  }

  function itemForKey(key) {
    var i;
    if (key.indexOf('app:') === 0) {
      for (i = 0; i < state.apps.length; i++) {
        var app = state.apps[i];
        if (appKey(app) === key) {
          return { key: key, kind: 'app', name: app.name, label: app.name, icon: app.icon, brand: brandFor(app.name), ref: app };
        }
      }
    } else if (key.indexOf('mod:') === 0) {
      for (i = 0; i < state.modules.length; i++) {
        var mod = state.modules[i];
        if (moduleKey(mod) === key) {
          var isTizenTube = TIZENTUBE_PATTERN.test(mod.appName);
          return {
            key: key, kind: 'module', name: mod.appName,
            label: isTizenTube ? 'YouTube ohne Werbung' : mod.appName,
            icon: null, brand: brandFor(mod.appName), ref: mod
          };
        }
      }
    }
    return null;
  }

  function favoriteItems() {
    var items = [];
    for (var i = 0; i < state.settings.favorites.length; i++) {
      var item = itemForKey(state.settings.favorites[i]);
      if (item) items.push(item);
    }
    return items;
  }

  function isFavorite(key) { return indexOf(state.settings.favorites, key) >= 0; }
  function isHidden(key) { return indexOf(state.settings.hidden, key) >= 0; }

  function findKey(list, keyOf, pattern) {
    for (var i = 0; i < list.length; i++) {
      var name = list[i].appName || list[i].name;
      if (pattern.test(name)) return keyOf(list[i]);
    }
    return null;
  }

  // Erste Favoriten: MagentaTV, YouTube (als TizenTube, falls vorhanden), Prime Video, Netflix.
  function applyDefaultFavorites() {
    if (state.settings.customized) return;
    var favorites = [];
    for (var i = 0; i < BRANDS.length; i++) {
      var key = null;
      if (BRANDS[i].id === 'youtube') key = findKey(state.modules, moduleKey, TIZENTUBE_PATTERN);
      if (!key) key = findKey(state.apps, appKey, BRANDS[i].match);
      if (key) favorites.push(key);
    }
    state.settings.favorites = favorites;
    saveSettings();
  }

  /* ---------- Kacheln ---------- */

  function brandFace(face, brand) {
    if (brand.id === 'magenta') {
      face.appendChild(img('icons/telekom.svg', 'brand-logo'));
      face.appendChild(el('div', 'wordmark', 'MagentaTV'));
    } else if (brand.id === 'youtube') {
      face.appendChild(img('icons/youtube.svg', 'brand-logo'));
    } else if (brand.id === 'netflix') {
      face.appendChild(img('icons/netflix.svg', 'brand-logo'));
    } else if (brand.id === 'prime') {
      var word = el('div', 'wordmark prime-word', 'prime ');
      word.appendChild(el('span', '', 'video'));
      face.appendChild(word);
    }
  }

  function plainFace(face, item) {
    var nameplate = el('div', 'tile-name', item.name);
    if (!item.icon) return face.appendChild(nameplate);
    var icon = img(SERVICE_URL + item.icon, 'tv-icon');
    icon.onerror = function () {
      if (icon.parentNode) icon.parentNode.replaceChild(nameplate, icon);
    };
    face.appendChild(icon);
  }

  function buildTileShell(key, size, extraClass, label) {
    var tile = el('div', 'tile focusable ' + size + (extraClass ? ' ' + extraClass : ''));
    tile.setAttribute('data-key', key);
    if (key === state.movingKey) tile.className += ' moving';
    tile.appendChild(el('div', 'tile-glow'));
    var face = el('div', 'tile-face');
    tile.appendChild(face);
    tile.appendChild(el('div', 'tile-shine'));
    tile.appendChild(el('div', 'tile-label', label));
    return { tile: tile, face: face };
  }

  function buildTile(item, size) {
    var shell = buildTileShell(item.key, size, item.brand ? 'brand-' + item.brand.id : '', item.label);
    if (item.brand) brandFace(shell.face, item.brand);
    else plainFace(shell.face, item);
    return shell.tile;
  }

  function buildAllAppsTile() {
    var shell = buildTileShell(ALL_APPS_KEY, 'large', 'all-apps', 'Alle Apps');
    var dots = el('div', 'dots');
    for (var i = 0; i < 9; i++) dots.appendChild(el('i'));
    shell.face.appendChild(dots);
    return shell.tile;
  }

  function buildAction(key, label) {
    var action = el('div', 'action focusable', label);
    action.setAttribute('data-key', key);
    return action;
  }

  /* ---------- Darstellung ---------- */

  function renderHome() {
    var inner = document.getElementById('home-inner');
    inner.innerHTML = '';
    var favorites = favoriteItems();
    for (var i = 0; i < favorites.length; i++) inner.appendChild(buildTile(favorites[i], 'large'));
    inner.appendChild(buildAllAppsTile());
    translate(inner, 'x', state.homeOffset);
  }

  function renderAll() {
    var inner = document.getElementById('all-inner');
    inner.innerHTML = '';
    var i, key;

    var appsGrid = el('div', 'all-grid');
    for (i = 0; i < state.apps.length; i++) {
      key = appKey(state.apps[i]);
      if (!isHidden(key)) appsGrid.appendChild(buildTile(itemForKey(key), 'small'));
    }
    inner.appendChild(el('div', 'all-group-title', 'Apps'));
    if (appsGrid.childNodes.length) inner.appendChild(appsGrid);
    else inner.appendChild(el('div', 'empty', state.appsLoaded ? 'Keine Apps gefunden.' : 'Apps werden geladen …'));

    var modulesGrid = el('div', 'all-grid');
    for (i = 0; i < state.modules.length; i++) {
      key = moduleKey(state.modules[i]);
      if (!isHidden(key)) modulesGrid.appendChild(buildTile(itemForKey(key), 'small'));
    }
    if (modulesGrid.childNodes.length) {
      inner.appendChild(el('div', 'all-group-title', 'TizenBrew'));
      inner.appendChild(modulesGrid);
    }

    var footer = el('div', 'all-footer');
    if (state.settings.hidden.length) {
      footer.appendChild(buildAction('act:unhide', 'Ausgeblendete einblenden (' + state.settings.hidden.length + ')'));
    }
    footer.appendChild(buildAction('act:reset', 'Favoriten zurücksetzen'));
    footer.appendChild(buildAction('act:reload', 'Neu laden'));
    footer.appendChild(el('div', 'credit', PHOTO_CREDIT));
    inner.appendChild(footer);

    translate(inner, 'y', state.allOffset);
  }

  function render() {
    var allOpen = state.view === 'all';
    document.body.className = allOpen ? 'all-open' : '';
    document.getElementById('home').className = allOpen ? 'hidden' : '';
    document.getElementById('all').className = allOpen ? '' : 'hidden';

    if (allOpen) renderAll();
    else renderHome();

    var status = document.getElementById('status');
    status.textContent = state.status;
    status.className = state.status ? '' : 'hidden';

    restoreFocus();
    renderMenu();
    renderHint();
  }

  function renderMenu() {
    var overlay = document.getElementById('overlay');
    var menuNode = document.getElementById('menu');
    if (!state.menu) {
      overlay.className = 'hidden';
      return;
    }
    menuNode.innerHTML = '';
    menuNode.appendChild(el('div', 'menu-title', state.menu.title));
    for (var i = 0; i < state.menu.items.length; i++) {
      menuNode.appendChild(el('div', 'menu-item' + (i === state.menu.index ? ' focused' : ''), state.menu.items[i].label));
    }
    overlay.className = '';
  }

  function renderHint() {
    var hint = document.getElementById('hint');
    var text = '';
    if (state.movingKey) text = '◀ ▶ verschieben · OK zum Abschließen';
    else if (state.view === 'all') text = 'OK gedrückt halten für Optionen · Zurück zum Startbildschirm';
    hint.textContent = text;
    hint.className = text ? '' : 'hidden';
  }

  function renderClock() {
    var now = new Date();
    document.getElementById('time').textContent = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    document.getElementById('date').textContent =
      WEEKDAYS[now.getDay()] + ', ' + now.getDate() + '. ' + MONTHS[now.getMonth()];
  }

  function loadWallpaper() {
    var src = indexOf(WINTER_MONTHS, new Date().getMonth()) >= 0 ? WALLPAPER_WINTER : WALLPAPER_SUMMER;
    var image = new Image();
    image.onload = function () {
      var wallpaper = document.getElementById('wallpaper');
      wallpaper.style.backgroundImage = 'url("' + src + '")';
      wallpaper.className = 'loaded';
    };
    image.src = src;
  }

  /* ---------- Fokus und Navigation ---------- */

  function activeInner() {
    return document.getElementById(state.view === 'all' ? 'all-inner' : 'home-inner');
  }

  function focusables() {
    return activeInner().querySelectorAll('.focusable');
  }

  function findByKey(key) {
    var nodes = focusables();
    for (var i = 0; i < nodes.length; i++) if (nodes[i].getAttribute('data-key') === key) return nodes[i];
    return null;
  }

  // Lage ohne laufende Animationen: offsetLeft/offsetTop im inneren Container.
  function layoutBox(node) {
    var x = node.offsetLeft;
    var y = node.offsetTop;
    var p = node.offsetParent;
    var inner = activeInner();
    while (p && p !== inner) {
      x += p.offsetLeft;
      y += p.offsetTop;
      p = p.offsetParent;
    }
    return { left: x, top: y, right: x + node.offsetWidth, bottom: y + node.offsetHeight,
      cx: x + node.offsetWidth / 2, cy: y + node.offsetHeight / 2 };
  }

  function setFocus(node) {
    var nodes = document.querySelectorAll('.focusable.focused');
    for (var i = 0; i < nodes.length; i++) nodes[i].className = nodes[i].className.replace(/\s*focused/g, '');
    if (!node) {
      state.focusKey = null;
      return;
    }
    node.className += ' focused';
    state.focusKey = node.getAttribute('data-key');
    scrollIntoView(node);
  }

  function restoreFocus() {
    var node = state.focusKey && state.hasNavigated ? findByKey(state.focusKey) : null;
    if (!node) node = focusables()[0] || null;
    setFocus(node);
  }

  function scrollIntoView(node) {
    var box = layoutBox(node);
    if (state.view === 'home') {
      var x = state.homeOffset;
      if (box.left + x < 0) x = -box.left;
      else if (box.right + x > HOME_VIEWPORT_WIDTH_PX) x = HOME_VIEWPORT_WIDTH_PX - box.right;
      state.homeOffset = x;
      translate(activeInner(), 'x', x);
      return;
    }
    var y = state.allOffset;
    var top = box.top - ALL_GROUP_TITLE_SPACE_PX;
    if (top + y < 0) y = -top;
    else if (box.bottom + y > ALL_VIEWPORT_HEIGHT_PX - ALL_SCROLL_MARGIN_PX) {
      y = ALL_VIEWPORT_HEIGHT_PX - ALL_SCROLL_MARGIN_PX - box.bottom;
    }
    state.allOffset = Math.min(0, y);
    translate(activeInner(), 'y', state.allOffset);
  }

  function neighbour(current, direction) {
    var from = layoutBox(current);
    var nodes = focusables();
    var horizontal = direction === 'left' || direction === 'right';
    var best = null;
    var bestPrimary = Infinity;
    var bestSecondary = Infinity;
    var candidates = [];
    var i;

    for (i = 0; i < nodes.length; i++) {
      if (nodes[i] === current) continue;
      var box = layoutBox(nodes[i]);
      var primary;
      if (direction === 'right') primary = box.cx - from.cx;
      else if (direction === 'left') primary = from.cx - box.cx;
      else if (direction === 'down') primary = box.cy - from.cy;
      else primary = from.cy - box.cy;
      if (primary <= 1) continue;
      if (horizontal && Math.abs(box.cy - from.cy) > SAME_ROW_TOLERANCE_PX) continue;
      if (!horizontal && primary <= SAME_ROW_TOLERANCE_PX) continue;
      candidates.push({ node: nodes[i], box: box, primary: primary });
    }

    if (horizontal) {
      for (i = 0; i < candidates.length; i++) {
        if (candidates[i].primary < bestPrimary) {
          bestPrimary = candidates[i].primary;
          best = candidates[i].node;
        }
      }
      return best;
    }

    // Senkrecht: zuerst die nächste Reihe, darin die waagrecht nächste Kachel.
    for (i = 0; i < candidates.length; i++) bestPrimary = Math.min(bestPrimary, candidates[i].primary);
    for (i = 0; i < candidates.length; i++) {
      if (candidates[i].primary - bestPrimary > SAME_ROW_TOLERANCE_PX) continue;
      var secondary = Math.abs(candidates[i].box.cx - from.cx);
      if (secondary < bestSecondary) {
        bestSecondary = secondary;
        best = candidates[i].node;
      }
    }
    return best;
  }

  function moveFocus(direction) {
    var current = state.focusKey ? findByKey(state.focusKey) : null;
    if (!current) return restoreFocus();
    var next = neighbour(current, direction);
    if (next) setFocus(next);
  }

  /* ---------- Aktionen ---------- */

  function showToast(text) {
    var toast = document.getElementById('toast');
    toast.textContent = text;
    toast.className = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.className = 'hidden'; }, TOAST_DURATION_MS);
  }

  function registerKeys(keys) {
    if (!window.tizen || !tizen.tvinputdevice || !keys) return;
    for (var i = 0; i < keys.length; i++) {
      try { tizen.tvinputdevice.registerKey(keys[i]); } catch (e) { /* Taste unbekannt: ignorieren. */ }
    }
  }

  function launchApp(app) {
    if (app.id.indexOf('demo.') === 0) return showToast('Vorschau: ' + app.name + ' würde jetzt starten.');
    getJson('/launch?id=' + encodeURIComponent(app.id)).then(function (result) {
      if (!result.ok) showToast(app.name + ' ließ sich nicht starten: ' + result.error);
    }, function () {
      showToast('Der Home-Dienst antwortet nicht. Bitte TizenBrew neu starten.');
    });
  }

  function launchModule(mod) {
    if (isPreview) return showToast('Vorschau: ' + mod.appName + ' würde jetzt in TizenBrew starten.');
    if (!tbSocket || tbSocket.readyState !== 1) return showToast('Keine Verbindung zu TizenBrew.');
    registerKeys(mod.keys);
    tbSocket.send(JSON.stringify({ type: TB_EVENT_LAUNCH_MODULE, payload: mod }));
    if (!mod.evaluateScriptOnDocumentStart) location.href = mod.appPath;
  }

  function openView(view, focusKey) {
    state.view = view;
    state.focusKey = focusKey || null;
    state.allOffset = 0;
    render();
  }

  function activate(key) {
    if (key === ALL_APPS_KEY) return openView('all');
    if (key === 'act:reload') return location.reload();
    if (key === 'act:unhide') {
      state.settings.hidden = [];
      markCustomized();
      return render();
    }
    if (key === 'act:reset') {
      state.settings.customized = false;
      applyDefaultFavorites();
      return openView('home');
    }
    var item = itemForKey(key);
    if (!item) return;
    if (item.kind === 'app') launchApp(item.ref);
    else launchModule(item.ref);
  }

  function openMenuFor(key) {
    var item = itemForKey(key);
    if (!item) return;
    var items = [{ label: 'Öffnen', run: function () { activate(key); } }];
    if (isFavorite(key) && state.view === 'home') {
      items.push({ label: 'Verschieben', run: function () { startMoving(key); } });
    }
    if (isFavorite(key)) {
      items.push({ label: 'Vom Startbildschirm entfernen', run: function () {
        state.settings.favorites = without(state.settings.favorites, key);
        markCustomized();
      } });
    } else {
      items.push({ label: 'Zum Startbildschirm hinzufügen', run: function () {
        state.settings.favorites.push(key);
        markCustomized();
      } });
    }
    if (state.view === 'all') {
      items.push({ label: 'Ausblenden', run: function () {
        state.settings.hidden.push(key);
        markCustomized();
      } });
    }
    items.push({ label: 'Abbrechen', run: function () {} });
    state.menu = { title: item.label, items: items, index: 0 };
    renderMenu();
  }

  function closeMenu(runSelected) {
    var menu = state.menu;
    state.menu = null;
    if (runSelected && menu) menu.items[menu.index].run();
    render();
  }

  function startMoving(key) {
    state.movingKey = key;
    state.focusKey = key;
  }

  function stopMoving() {
    state.movingKey = null;
    markCustomized();
    render();
  }

  function moveFavorite(step) {
    var favorites = state.settings.favorites;
    var from = indexOf(favorites, state.movingKey);
    var to = from + step;
    // Fehlende Einträge (deinstallierte Apps) überspringen.
    while (to >= 0 && to < favorites.length && !itemForKey(favorites[to])) to += step;
    if (from < 0 || to < 0 || to >= favorites.length) return;
    favorites[from] = favorites[to];
    favorites[to] = state.movingKey;
    render();
  }

  /* ---------- Tasten ---------- */

  function isBackKey(code) {
    return code === KEY.BACK || code === KEY.ESCAPE || code === KEY.BACKSPACE;
  }

  function handleMenuKey(code) {
    var menu = state.menu;
    if (code === KEY.UP) menu.index = Math.max(0, menu.index - 1);
    else if (code === KEY.DOWN) menu.index = Math.min(menu.items.length - 1, menu.index + 1);
    else if (code === KEY.ENTER) return closeMenu(true);
    else if (isBackKey(code) || code === KEY.RED) return closeMenu(false);
    renderMenu();
  }

  function handleMovingKey(code) {
    if (code === KEY.LEFT) moveFavorite(-1);
    else if (code === KEY.RIGHT) moveFavorite(1);
    else if (code === KEY.ENTER || isBackKey(code)) stopMoving();
  }

  function canOpenMenu() {
    return state.focusKey && state.focusKey.indexOf('act:') !== 0;
  }

  function onEnterDown() {
    if (!press.holding) {
      press.holding = true;
      press.repeats = 0;
      press.longFired = false;
      clearTimeout(press.timer);
      // Manche Fernbedienungen senden kein keyup: dann nach kurzer Zeit als Klick werten.
      press.timer = setTimeout(function () {
        if (press.holding && !press.longFired && press.repeats === 0) {
          press.holding = false;
          if (state.focusKey) activate(state.focusKey);
        }
      }, MISSING_KEYUP_TIMEOUT_MS);
      return;
    }
    press.repeats++;
    if (press.repeats >= LONG_PRESS_REPEAT_COUNT && !press.longFired) {
      press.longFired = true;
      clearTimeout(press.timer);
      if (canOpenMenu()) openMenuFor(state.focusKey);
    }
  }

  function onEnterUp() {
    if (!press.holding) return;
    clearTimeout(press.timer);
    press.holding = false;
    if (!press.longFired && state.focusKey) activate(state.focusKey);
  }

  function onKeyDown(event) {
    var code = event.keyCode;
    var handled = true;
    state.hasNavigated = true;

    if (state.menu) {
      if (code === KEY.ENTER && press.holding) { event.preventDefault(); return; }
      handleMenuKey(code);
    } else if (state.movingKey) {
      handleMovingKey(code);
    } else if (code === KEY.LEFT) moveFocus('left');
    else if (code === KEY.RIGHT) moveFocus('right');
    else if (code === KEY.UP) moveFocus('up');
    else if (code === KEY.DOWN) moveFocus('down');
    else if (code === KEY.ENTER) onEnterDown();
    else if (code === KEY.RED || (isPreview && code === KEY.MENU_PREVIEW)) {
      if (canOpenMenu()) openMenuFor(state.focusKey);
    } else if (isBackKey(code) && state.view === 'all') {
      openView('home', ALL_APPS_KEY);
    } else handled = false;

    if (handled) event.preventDefault();
  }

  function onKeyUp(event) {
    if (event.keyCode !== KEY.ENTER) return;
    if (state.menu || state.movingKey) {
      press.holding = false;
      clearTimeout(press.timer);
      return;
    }
    onEnterUp();
  }

  /* ---------- Daten laden ---------- */

  function loadApps(attempt) {
    return getJson('/apps').then(function (result) {
      if (!result.ok) throw new Error(result.error);
      return result.apps;
    }).catch(function (error) {
      if (attempt + 1 >= SERVICE_RETRY_COUNT) throw error;
      return wait(SERVICE_RETRY_DELAY_MS).then(function () { return loadApps(attempt + 1); });
    });
  }

  function refreshDefaults() {
    if (!state.settings.customized && state.appsLoaded) applyDefaultFavorites();
    render();
  }

  function onAppsLoaded(apps) {
    state.apps = apps;
    state.appsLoaded = true;
    refreshDefaults();
  }

  function isOwnModule(mod) {
    return mod.packageType === 'app' && location.href.indexOf(mod.appPath) === 0;
  }

  function onModulesLoaded(modules) {
    var list = [];
    for (var i = 0; i < modules.length; i++) {
      if (modules[i] && modules[i].appPath && !isOwnModule(modules[i])) list.push(modules[i]);
    }
    state.modules = list;
    state.modulesLoaded = true;
    refreshDefaults();
  }

  function connectTizenBrew() {
    try {
      tbSocket = new WebSocket(TIZENBREW_WS_URL);
    } catch (e) {
      return;
    }
    tbSocket.onopen = function () {
      tbSocket.send(JSON.stringify({ type: TB_EVENT_GET_MODULES, payload: true }));
    };
    tbSocket.onmessage = function (event) {
      var data;
      try { data = JSON.parse(event.data); } catch (e) { return; }
      if (data && data.type === TB_EVENT_GET_MODULES && data.payload) onModulesLoaded(data.payload);
    };
  }

  function fitStage() {
    var scale = Math.min(window.innerWidth / STAGE_WIDTH_PX, window.innerHeight / STAGE_HEIGHT_PX);
    var value = scale === 1 ? '' : 'scale(' + scale + ')';
    document.body.style.webkitTransformOrigin = document.body.style.transformOrigin = '0 0';
    document.body.style.webkitTransform = document.body.style.transform = value;
  }

  function start() {
    fitStage();
    window.addEventListener('resize', fitStage);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    loadWallpaper();
    renderClock();
    setInterval(renderClock, CLOCK_INTERVAL_MS);
    if (isPreview) state.status = 'Vorschau';
    render();

    if (isPreview) onModulesLoaded(DEMO_MODULES);
    else connectTizenBrew();

    loadApps(0).then(onAppsLoaded, function () {
      if (isPreview) {
        onAppsLoaded(DEMO_APPS);
      } else {
        state.status = 'Home-Dienst nicht erreichbar';
        state.appsLoaded = true;
        render();
      }
    });
  }

  start();
})();
