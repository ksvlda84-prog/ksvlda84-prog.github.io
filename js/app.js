/* =========================================================
   Студия Виктории Рассохиной — скрипты
   Прайс-лист: prices.xlsx (главный источник) → prices.json (запасной)
   ========================================================= */
(function () {
  'use strict';

  /* ---------- Хранилище без падений (приватный режим и т. п.) ---------- */
  const store = {
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* =========================================================
     1. ПРАЙС-ЛИСТ
     ========================================================= */
  const CATEGORIES = ['esthetic', 'spa', 'hardware', 'body', 'epilation'];
  const CATEGORY_LABELS = {
    esthetic: 'Уход за лицом', spa: 'СПА-программы', hardware: 'Аппаратная косметология',
    body: 'Коррекция тела', epilation: 'Эпиляция'
  };

  // Ключ нормализуется: нижний регистр, без пробелов и знаков
  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');

  const COLUMN_ALIASES = {
    id: ['id', 'номер', 'n'],
    category: ['категориякод', 'категория', 'category', 'cat', 'раздел'],
    type: ['типстроки', 'тип', 'type'],
    name: ['названиеуслуги', 'название', 'услуга', 'наименование', 'name'],
    desc: ['описаниедетали', 'описание', 'детали', 'desc', 'description'],
    price: ['цена', 'стоимость', 'price'],
    oldPrice: ['стараяценазачеркнутая', 'стараяцена', 'было', 'oldprice', 'ценадоскидки'],
    icon: ['иконкаfontawesome', 'иконка', 'icon']
  };

  const CATEGORY_ALIASES = {
    esthetic: ['esthetic', 'эстетическая', 'эстетика', 'эстетическаякосметология', 'уходзалицом', 'лицо'],
    spa: ['spa', 'спа', 'спапрограммы', 'спапрограмма'],
    hardware: ['hardware', 'аппаратная', 'аппаратнаякосметология', 'аппарат'],
    body: ['body', 'коррекциятела', 'тело', 'коррекцияфигуры'],
    epilation: ['epilation', 'эпиляция', 'депиляция', 'шугаринг']
  };

  const TYPE_ALIASES = {
    item: ['item', 'услуга', 'карточка', 'обычная'],
    complex: ['complex', 'комплекс', 'комплексы'],
    subheader: ['subheader', 'подзаголовок', 'заголовок'],
    gift: ['gift', 'подарок']
  };

  // Иконки Font Awesome Pro, которых нет в бесплатной версии → похожие бесплатные
  const ICON_ALIASES = { 'fa-sparkles': 'fa-wand-magic-sparkles' };
  const FALLBACK_ICON = 'fa-spa';

  function lookup(table, value) {
    const key = norm(value);
    for (const code in table) if (table[code].includes(key)) return code;
    return null;
  }

  function normalizeIcon(v) {
    const skip = ['fa', 'fas', 'far', 'fab', 'fal', 'fad', 'fa-solid', 'fa-regular', 'fa-brands'];
    const tokens = String(v == null ? '' : v).trim().toLowerCase().split(/\s+/).filter(t => t && !skip.includes(t));
    if (!tokens.length) return FALLBACK_ICON;
    let name = tokens[tokens.length - 1];
    if (!name.startsWith('fa-')) name = 'fa-' + name;
    if (!/^fa-[a-z0-9-]+$/.test(name)) return FALLBACK_ICON;
    return ICON_ALIASES[name] || name;
  }

  const priceFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  function formatPrice(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number') return priceFmt.format(v) + ' ₽';
    const s = String(v).trim().replace(/\s+/g, ' ');
    // «2500», «2 500», «2500 ₽», «2500р», «2500 руб.» → «2 500 ₽»
    const m = s.match(/^(\d[\d ]*(?:[.,]\d{1,2})?)\s*(?:₽|р\.?|руб\.?|rub)?$/i);
    if (m) {
      const n = Number(m[1].replace(/ /g, '').replace(',', '.'));
      if (!isNaN(n)) return priceFmt.format(n) + ' ₽';
    }
    return s; // «от 3 500 ₽», «по запросу» и т. п. — как написано
  }

  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

  /**
   * Превращает строки таблицы в услуги. Возвращает { items, warnings }.
   * Ничего не теряется молча: всё подозрительное попадает в warnings.
   */
  function normalizeRows(rawRows) {
    const items = [];
    const warnings = [];
    let lastCategory = null;

    rawRows.forEach((raw, idx) => {
      const rowNo = idx + 2; // строка 1 — заголовки
      const row = {};
      for (const key in raw) row[norm(key)] = raw[key];
      const get = (field) => {
        for (const a of COLUMN_ALIASES[field]) if (row[a] !== undefined && row[a] !== '') return row[a];
        return '';
      };

      const name = clean(get('name'));
      const hasAnything = Object.values(raw).some(v => clean(v) !== '');
      if (!hasAnything) return; // пустая строка
      if (!name) { warnings.push(`Строка ${rowNo}: нет названия — строка пропущена.`); return; }

      let category = null;
      const rawCat = clean(get('category'));
      if (!rawCat) {
        if (lastCategory) { category = lastCategory; warnings.push(`Строка ${rowNo} «${name}»: не указана категория — взята предыдущая («${lastCategory}»).`); }
        else { category = 'esthetic'; warnings.push(`Строка ${rowNo} «${name}»: не указана категория — поставлена «esthetic».`); }
      } else {
        category = lookup(CATEGORY_ALIASES, rawCat);
        if (!category) { warnings.push(`Строка ${rowNo} «${name}»: неизвестная категория «${rawCat}» — услуга НЕ показана. Допустимо: ${CATEGORIES.join(', ')}.`); return; }
      }
      lastCategory = category;

      let type = 'item';
      const rawType = clean(get('type'));
      if (rawType) {
        type = lookup(TYPE_ALIASES, rawType);
        if (!type) { warnings.push(`Строка ${rowNo} «${name}»: неизвестный тип «${rawType}» — показана как обычная услуга (item).`); type = 'item'; }
      }

      const price = formatPrice(get('price'));
      if ((type === 'item' || type === 'complex') && !price) warnings.push(`Строка ${rowNo} «${name}»: не указана цена.`);

      items.push({
        id: get('id') || idx + 1,
        category, type, name,
        desc: clean(get('desc')),
        price,
        oldPrice: price ? formatPrice(get('oldPrice')) : '',
        icon: normalizeIcon(get('icon'))
      });
    });
    return { items, warnings };
  }

  function workbookToRows(wb) {
    const sheetName = wb.SheetNames.find(n => /прайс|price/i.test(n)) || wb.SheetNames[0];
    return XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
  }

  /* ---------- Отрисовка (без innerHTML — никакого XSS) ---------- */
  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }
  function icon(name) {
    const i = document.createElement('i');
    i.className = 'fas ' + name;
    i.setAttribute('aria-hidden', 'true');
    return i;
  }

  const byId = id => document.getElementById(id);
  const search = byId('priceSearch');
  const results = byId('searchResults');
  const pricePanel = byId('servicesContainer');
  const tabs = [...document.querySelectorAll('.services-tabs .tab-btn')];
  const tabList = document.querySelector('.services-tabs');
  const clearSearch = byId('clearSearch');
  let currentItems = [];

  function priceRow(item) {
    if (item.type === 'subheader') return el('h3', 'price-sub', item.name);
    if (item.type === 'gift') {
      const gift = el('div', 'gift-note');
      gift.append(icon(item.icon), el('span', null, item.name));
      return gift;
    }
    const row = el('button', item.type === 'complex' ? 'price-complex' : 'price-item');
    row.type = 'button';
    row.dataset.book = item.name;
    const mark = el('span', 'price-icon');
    mark.append(icon(item.icon));
    const text = el('span', 'price-text');
    text.append(el('span', 'price-name', item.name));
    if (item.desc) text.append(el('span', 'price-desc', item.desc));

    const value = el('span', 'price-val');
    if (item.oldPrice) {
      const old = el('s', 'price-old', item.oldPrice);
      old.append(el('span', 'sr-only', ' (прежняя цена)'));
      value.append(old);
    }
    value.append(el('span', 'price-now', item.price || 'По запросу'));
    const action = el('span', 'circle');
    action.append(document.querySelector('.header-actions .btn .icon').cloneNode(true));
    row.append(mark, text, value, action, el('span', 'sr-only', 'Записаться'));
    return row;
  }

  function renderServices(items) {
    currentItems = items;
    for (const cat of CATEGORIES) {
      const list = items.filter(item => item.category === cat);
      byId(cat).replaceChildren(...list.map(priceRow));
      if (!list.length) byId(cat).append(el('p', 'services-state', 'В этом разделе пока нет услуг.'));
    }
    pricePanel.setAttribute('aria-busy', 'false');
    search.disabled = false;
    updateSearch();
    fixMissingIcons();
  }

  function updateSearch() {
    const query = norm(search.value);
    results.hidden = !query;
    clearSearch.hidden = !query;
    tabList.hidden = !!query;
    pricePanel.hidden = !!query;
    results.replaceChildren();
    byId('searchStatus').textContent = '';
    if (!query) return;

    const matches = currentItems.filter(item =>
      ['item', 'complex'].includes(item.type) && norm(item.name + ' ' + item.desc).includes(query)
    );
    for (const cat of CATEGORIES) {
      const group = matches.filter(item => item.category === cat);
      if (!group.length) continue;
      const list = el('div', 'search-group');
      list.append(...group.map(priceRow));
      results.append(el('h3', 'price-sub', CATEGORY_LABELS[cat]), list);
    }
    const empty = 'По этому запросу ничего не нашлось. Попробуйте другое название.';
    if (!matches.length) results.append(el('p', 'services-state', empty));
    byId('searchStatus').textContent = matches.length ? 'Найдено услуг: ' + matches.length : empty;
  }
  search.addEventListener('input', updateSearch);
  clearSearch.addEventListener('click', () => {
    search.value = '';
    updateSearch();
    tabList.querySelector('[aria-selected="true"]').focus({preventScroll: true});
  });
  search.addEventListener('keydown', event => {
    if (event.key === 'Escape') { search.value = ''; updateSearch(); }
  });

  /** Если Font Awesome не знает иконку (например, Pro-иконка), ставим запасную — вместо пустого квадрата */
  function fixMissingIcons() {
    const run = () => {
      const fixed = [];
      document.querySelectorAll('.price-icon i, .gift-note i').forEach(i => {
        const c = getComputedStyle(i, '::before').content;
        if (!c || c === 'none' || c === 'normal' || c === '""') {
          const old = [...i.classList].find(k => k.startsWith('fa-') && k !== 'fa-solid');
          fixed.push(old);
          i.classList.remove(old); i.classList.add(FALLBACK_ICON);
        }
      });
      window.__iconsFixed = fixed;
    };
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run, { once: true });
  }

  function showLoadError() {
    currentItems = [];
    search.value = '';
    search.disabled = true;
    updateSearch();
    for (const cat of CATEGORIES) {
      const message = el('p', 'services-state');
      message.append('Не удалось загрузить прайс-лист. Уточните цены по телефону ');
      const phone = el('a', null, '+7 (918) 493-20-08');
      phone.href = 'tel:+79184932008';
      message.append(phone, '.');
      byId(cat).replaceChildren(message);
    }
    pricePanel.setAttribute('aria-busy', 'false');
  }

  const workbookUrl = byId('downloadExcelBtn').href;

  // При открытии index.html с диска fetch не может читать соседние файлы.
  // Только в этом режиме загружаем копию таблицы из tools/preview.py.
  function localWorkbook() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'js/prices-local.js';
      script.onload = () => resolve(script.dataset.xlsx);
      script.onerror = () => reject(new Error('Локальная копия прайса недоступна'));
      document.head.append(script);
    });
  }

  async function loadFromXlsx() {
    if (typeof XLSX === 'undefined') throw new Error('SheetJS не загрузился');
    if (workbookUrl.startsWith('file:')) {
      const wb = XLSX.read(await localWorkbook(), { type: 'base64' });
      return normalizeRows(workbookToRows(wb));
    }
    const res = await fetch(workbookUrl, { cache: 'no-store' });
    if (!res.ok) throw new Error('prices.xlsx: HTTP ' + res.status);
    const wb = XLSX.read(await res.arrayBuffer(), { type: 'array' });
    return normalizeRows(workbookToRows(wb));
  }

  async function loadFromJson() {
    const res = await fetch('prices.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('prices.json: HTTP ' + res.status);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('prices.json: ожидался массив');
    return normalizeRows(data);
  }

  async function initServices() {
    let result = null, source = null;
    try { result = await loadFromXlsx(); source = 'xlsx'; }
    catch (e) { console.warn('[прайс] Excel не прочитан, пробую prices.json →', e.message); }
    if (!result || !result.items.length) {
      try { result = await loadFromJson(); source = 'json'; }
      catch (e) { console.warn('[прайс] prices.json тоже не прочитан →', e.message); }
    }
    if (result && result.items.length) {
      renderServices(result.items);
      if (result.warnings.length) console.warn('[прайс] Замечания к таблице:\n' + result.warnings.join('\n'));
    } else {
      showLoadError();
    }
    window.__prices = { source, items: result ? result.items : [], warnings: result ? result.warnings : [] };
    document.dispatchEvent(new CustomEvent('prices:ready'));
  }

  /* ---------- Панель администратора: предпросмотр Excel ---------- */
  const adminPanel = document.getElementById('adminPanel');
  const adminStatus = document.getElementById('adminStatus');
  const fileInput = document.getElementById('excelFileInput');

  function toggleAdmin(force) { adminPanel.classList.toggle('active', force); }
  if (/[?&]admin=1\b/.test(location.search)) toggleAdmin(true);
  window.addEventListener('keydown', (e) => {
    if (e.shiftKey && e.altKey && e.code === 'KeyA') toggleAdmin(); // работает и с русской раскладкой, и на Mac
  });

  function statusMessage(okText, warnings) {
    adminStatus.replaceChildren();
    adminStatus.appendChild(el('div', 'ok', okText));
    if (warnings.length) {
      const w = el('div', 'warn');
      w.appendChild(el('strong', null, `Нужно проверить (${warnings.length}):`));
      const ul = el('ul');
      warnings.forEach(t => ul.appendChild(el('li', null, t)));
      w.appendChild(ul);
      adminStatus.appendChild(w);
    }
  }

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (typeof XLSX === 'undefined') throw new Error('Библиотека чтения Excel ещё не загрузилась');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const { items, warnings } = normalizeRows(workbookToRows(wb));
      if (!items.length) throw new Error('В файле не найдено ни одной услуги. Проверьте заголовки столбцов.');
      renderServices(items);
      statusMessage(`Предпросмотр: загружено ${items.length} строк из «${file.name}». Посетители этого пока НЕ видят — чтобы опубликовать, замените prices.xlsx в репозитории.`, warnings);
    } catch (err) {
      adminStatus.replaceChildren(el('div', 'warn', 'Ошибка чтения файла: ' + err.message));
    }
    fileInput.value = '';
  });

  document.getElementById('resetPreviewBtn').addEventListener('click', async () => {
    adminStatus.replaceChildren();
    document.getElementById('servicesContainer').setAttribute('aria-busy', 'true');
    await initServices();
  });

  initServices();

  /* Вкладки, переходы из видео и быстрых ссылок */
  function selectTab(tab, focus = false) {
    search.value = '';
    updateSearch();
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      byId(t.dataset.tab).classList.toggle('active', on);
    }
    if (focus) tab.focus({ preventScroll: true });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const destinations = {
        ArrowRight: (i+1) % tabs.length, ArrowLeft: (i+tabs.length-1) % tabs.length,
        Home: 0, End: tabs.length-1
      };
      if (Object.hasOwn(destinations, event.key)) {
        event.preventDefault();
        selectTab(tabs[destinations[event.key]], true);
      }
    });
  });
  document.querySelectorAll('[data-category]').forEach(link => {
    link.addEventListener('click', () => selectTab(byId('tab-' + link.dataset.category)));
  });

  /* Ссылки мессенджеров постоянны. Выбранная услуга не попадает в URL. */
  const booking = byId('booking');
  const selection = byId('selection');
  const copyStatus = byId('copyStatus');
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-book]');
    if (!trigger || !booking.showModal) return;
    event.preventDefault();
    selection.textContent = trigger.dataset.book;
    byId('selectedService').hidden = selection.hidden = !selection.textContent;
    copyStatus.textContent = '';
    booking.showModal();
  });
  byId('copyService').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(selection.textContent);
      copyStatus.textContent = 'Название скопировано';
    } catch {
      window.getSelection()?.selectAllChildren(selection);
      copyStatus.textContent = 'Скопируйте выделенный текст вручную';
    }
  });
  booking.addEventListener('close', () => {
    selection.textContent = '';
    copyStatus.textContent = '';
  });
  booking.addEventListener('click', event => {
    if (event.target !== booking) return;
    const {left,right,top,bottom} = booking.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) booking.close();
  });

  const privacy = byId('privacy');
  function showPrivacy() {
    if (location.hash !== '#privacy') return;
    privacy.open = true;
    privacy.scrollIntoView({block: 'start'});
  }
  byId('bookingPrivacy').addEventListener('click', () => {
    booking.close();
    privacy.open = true;
    privacy.querySelector('summary').focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', showPrivacy);
  document.addEventListener('prices:ready', showPrivacy, {once: true});

  /* Меню, тема и прогресс чтения */
  const navigation = document.querySelector('.navigation');
  const menuBtn = byId('menuBtn');
  const menu = byId('menu');
  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  }
  menuBtn.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('click', e => { if (!navigation.contains(e.target)) setMenu(false); });
  document.addEventListener('focusin', e => { if (!navigation.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); }
  });

  const root = document.documentElement;
  const themeBtn = byId('themeBtn');
  function setTheme(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.title = dark ? 'Включить светлую тему' : 'Включить тёмную тему';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#18111b' : '#faf2f6';
  }
  setTheme(root.dataset.theme === 'dark');
  themeBtn.addEventListener('click', () => {
    setTheme(root.dataset.theme !== 'dark');
    store.set('vr-theme', root.dataset.theme);
  });
  const navbar = byId('navbar');
  const progress = byId('progress');
  function updateScroll() {
    const total = root.scrollHeight - innerHeight;
    const percent = total > 0 ? Math.round(scrollY / total * 100) : 0;
    progress.textContent = Math.max(0, Math.min(100, percent)) + '%';
    navbar.classList.toggle('scrolled', scrollY > 24);
  }
  window.addEventListener('scroll', updateScroll, {passive: true});
  window.addEventListener('resize', updateScroll);
  new ResizeObserver(updateScroll).observe(document.body);
  updateScroll();

  /* Останавливаем кадры вне экрана. При экономии трафика оставляем постеры. */
  const videos = document.querySelectorAll('.category video');
  const motionButtons = document.querySelectorAll('.motion-btn');
  const visible = new Set();
  const hero = byId('top');
  let paused = reduceMotion.matches || !!navigator.connection?.saveData;

  function updateMotion() {
    root.classList.toggle('paused', paused);
    root.classList.toggle('motion-enabled', !paused);
    hero.classList.toggle('offscreen', !visible.has(hero) || document.hidden);
    motionButtons.forEach(btn => {
      btn.title = paused ? 'Включить анимацию' : 'Остановить анимацию';
      btn.setAttribute('aria-label', btn.title);
    });
    videos.forEach(video => {
      if (paused || !visible.has(video) || document.hidden) { video.pause(); return; }
      video.closest('.category').classList.add('arrived');
      if (!video.hasAttribute('src')) video.src = video.dataset.src;
      if (video.paused) video.play().catch(() => { /* Остаётся статичный кадр. */ });
    });
  }
  motionButtons.forEach(btn => btn.addEventListener('click', () => {
    paused = !paused;
    updateMotion();
  }));
  reduceMotion.addEventListener('change', () => { paused = reduceMotion.matches; updateMotion(); });
  document.addEventListener('visibilitychange', updateMotion);
  const mediaObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio > 0) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    updateMotion();
  }, {threshold: [0, .01]});
  [hero, ...videos].forEach(element => mediaObserver.observe(element));
  updateMotion();

  /* Статическая точка студии. Не делегируем виджету доступ к GPS. */
  const map = byId('map');
  const showMap = byId('showMap');
  const hideMap = byId('hideMap');
  showMap.addEventListener('click', () => {
    if (map.querySelector('iframe')) return;
    const frame = el('iframe');
    frame.title = 'Краснодар, ул. Героя Яцкова И. В., 15к2';
    frame.allow = "geolocation 'none'; camera 'none'; microphone 'none'";
    frame.referrerPolicy = 'no-referrer';
    frame.src = 'https://yandex.ru/map-widget/v1/?ll=39.040135%2C45.070855&pt=39.040135%2C45.070855%2Cpm2rdm&z=17';
    showMap.hidden = true;
    map.append(frame);
    hideMap.hidden = false;
    hideMap.focus({ preventScroll: true });
  });
  hideMap.addEventListener('click', () => {
    map.querySelector('iframe')?.remove();
    hideMap.hidden = true;
    showMap.hidden = false;
    showMap.focus({ preventScroll: true });
  });

  const track = document.getElementById('galleryTrack');
  const prev = document.getElementById('galleryPrev');
  const next = document.getElementById('galleryNext');
  function moveGallery(direction) {
    const positions = [...track.children].map(photo =>
      Math.min(photo.offsetLeft - track.firstElementChild.offsetLeft, track.scrollWidth - track.clientWidth));
    const left = direction > 0
      ? positions.find(x => x > track.scrollLeft + 8)
      : positions.reverse().find(x => x < track.scrollLeft - 8);
    if (left !== undefined) track.scrollTo({ left, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }
  prev.addEventListener('click', () => moveGallery(-1));
  next.addEventListener('click', () => moveGallery(1));
  function updateGalleryButtons() {
    prev.disabled = track.scrollLeft < 8;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
  }
  track.addEventListener('scroll', updateGalleryButtons, { passive: true });
  window.addEventListener('resize', updateGalleryButtons);
  updateGalleryButtons();
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next.click(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev.click(); }
  });

  byId('year').textContent = new Date().getFullYear();
})();
