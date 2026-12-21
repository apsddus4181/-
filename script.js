/**
 * HAN SEUNGYEON PHOTOGRAPHY — Vanilla JavaScript Application
 * Hash Routing · Zigzag Editorial Gallery · Project Detail · Lightbox · Film Controls · Admin Manager
 */

(function () {
  'use strict';

  var ADMIN_PASSCODE = '0731';
  var STORAGE_KEY = 'han_portfolio_overrides_v1';
  var SESSION_KEY = 'han_admin_session_v1';
  var IDB_NAME = 'han_portfolio_media_db';
  var IDB_STORE = 'files';

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  var defaultConfig = deepClone(window.PORTFOLIO_CONFIG || {});
  var defaultProjects = deepClone(
    Array.isArray(window.PORTFOLIO_PROJECTS) ? window.PORTFOLIO_PROJECTS : []
  );

  var config = deepClone(defaultConfig);
  var projects = deepClone(defaultProjects);

  var mainEl = document.getElementById('main-content');
  var footerCopyEl = document.getElementById('footer-copy');
  var backToTopBtn = document.getElementById('back-to-top-btn');
  var openAdminModalBtn = document.getElementById('open-admin-modal-btn');
  var mobileAdminBtn = document.getElementById('mobile-admin-btn');
  var mobileToggleBtn = document.getElementById('mobile-menu-toggle');
  var mobileCloseBtn = document.getElementById('mobile-menu-close');
  var mobileDrawer = document.getElementById('mobile-nav-drawer');

  // Admin modal elements
  var adminModalEl = document.getElementById('admin-auth-modal');
  var adminModalCloseBtn = document.getElementById('admin-modal-close');
  var adminModalCancelBtn = document.getElementById('admin-modal-cancel');
  var adminModalForm = document.getElementById('admin-modal-form');
  var adminModalPassInput = document.getElementById('admin-modal-passcode');
  var adminModalErrorEl = document.getElementById('admin-modal-error');

  // Lightbox elements
  var lightboxEl = document.getElementById('lightbox');
  var lightboxCounterEl = document.getElementById('lightbox-counter');
  var lightboxMediaWrap = document.getElementById('lightbox-media-wrap');
  var lightboxCaptionEl = document.getElementById('lightbox-caption');
  var lightboxCloseBtn = document.getElementById('lightbox-close');
  var lightboxPrevBtn = document.getElementById('lightbox-prev');
  var lightboxNextBtn = document.getElementById('lightbox-next');
  var lightboxMobilePrevBtn = document.getElementById('lightbox-mobile-prev');
  var lightboxMobileNextBtn = document.getElementById('lightbox-mobile-next');
  var lightboxStageEl = document.getElementById('lightbox-stage');

  var state = {
    activeCategory: 'ALL',
    lightboxSlides: [],
    lightboxIndex: 0,
    lastFocusedBeforeLightbox: null,
    lastFocusedBeforeModal: null,
    revealObserver: null,
    mediaCache: {}, // key -> objectURL
    adminTab: 'home', // 'home' | 'film' | 'works' | 'profile'
    adminSelectedProjectId: projects.length ? projects[0].id : '',
    adminStatusMsg: '',
    confirmReset: false,
    confirmDeleteProjectId: '',
    workSlideTimers: [],
    cloudMediaCache: {}, // mediaId -> dataUrl
    cloudUser: null,
    cloudPublishing: false,
  };

  /* ------------------------------------------------------------------------
     IndexedDB Media Storage & Local Persistence
  ------------------------------------------------------------------------ */

  function openMediaDB() {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Failed to open media DB'));
      };
    });
  }

  function saveMediaBlob(key, fileOrBlob) {
    return openMediaDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(fileOrBlob, key);
        tx.oncomplete = function () {
          if (state.mediaCache[key]) {
            URL.revokeObjectURL(state.mediaCache[key]);
          }
          state.mediaCache[key] = URL.createObjectURL(fileOrBlob);
          resolve('idb://' + key);
        };
        tx.onerror = function () {
          reject(tx.error || new Error('Failed to store media'));
        };
      });
    });
  }

  function getMediaBlob(key) {
    if (!key) return Promise.resolve(null);
    return openMediaDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = function () {
            resolve(req.result instanceof Blob ? req.result : null);
          };
          req.onerror = function () {
            resolve(null);
          };
        });
      })
      .catch(function () {
        return null;
      });
  }

  function deleteMediaBlob(key) {
    if (!key) return Promise.resolve();
    if (state.mediaCache[key]) {
      URL.revokeObjectURL(state.mediaCache[key]);
      delete state.mediaCache[key];
    }
    return openMediaDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(key);
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            resolve();
          };
        });
      })
      .catch(function () {
        return Promise.resolve();
      });
  }

  function clearAllMediaBlobs() {
    Object.keys(state.mediaCache).forEach(function (k) {
      URL.revokeObjectURL(state.mediaCache[k]);
    });
    state.mediaCache = {};
    return openMediaDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            resolve();
          };
        });
      })
      .catch(function () {
        return Promise.resolve();
      });
  }

  function loadAllMediaBlobs() {
    return openMediaDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var store = tx.objectStore(IDB_STORE);
          var cursorReq = store.openCursor();
          cursorReq.onsuccess = function (e) {
            var cursor = e.target.result;
            if (cursor) {
              var key = String(cursor.key);
              if (cursor.value instanceof Blob) {
                state.mediaCache[key] = URL.createObjectURL(cursor.value);
              }
              cursor.continue();
            } else {
              resolve();
            }
          };
          cursorReq.onerror = function () {
            resolve();
          };
        });
      })
      .catch(function () {
        return Promise.resolve();
      });
  }

  function loadOverrides() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && parsed.config) {
        config = deepMerge(deepClone(defaultConfig), parsed.config);
      }
      if (config && config.worksSection) {
        config.worksSection.categories = [
          'ALL',
          'PYGMALION',
          'REFLECTION',
          'IN BLOOM',
          'STILL',
          'BEYOND',
        ];
      }
      if (parsed && Array.isArray(parsed.projects)) {
        var restoreTitleMap = {
          PYGMALION: 'Pygmalion.',
          REFLECTION: 'Romantic Reverie.',
          'IN BLOOM': 'Timeless.',
          BEYOND: 'Silent Poetry.',
        };
        var categoryMap = {
          'FINE ART': 'PYGMALION',
          DRESS: 'REFLECTION',
          PORTRAIT: 'IN BLOOM',
          DETAILS: 'BEYOND',
        };
        projects = parsed.projects.map(function (p) {
          var next = p;
          if (next && restoreTitleMap[next.title]) {
            next.title = restoreTitleMap[next.title];
          }
          var upperCat = (next && next.category ? next.category : '').toUpperCase();
          if (next && categoryMap[upperCat]) {
            next.category = categoryMap[upperCat];
            next.categoryLabel = categoryMap[upperCat];
          }
          if (
            next &&
            (next.id === 'beyond' ||
              next.id === 'silent-poetry' ||
              (next.category || '').trim().toUpperCase() === 'BEYOND' ||
              (next.title || '').trim().toUpperCase() === 'BEYOND')
          ) {
            next.hideCraftNotes = true;
          }
          return next;
        });
        ensureStillProject();
      }
      if (
        projects.length &&
        !projects.some(function (p) {
          return p.id === state.adminSelectedProjectId;
        })
      ) {
        state.adminSelectedProjectId = projects[0].id;
      }
    } catch (_err) {
      // Ignore corrupt local storage gracefully
    }
  }

  function saveOverrides() {
    projects.forEach(function (p) {
      if (isBeyondProject(p)) {
        p.hideCraftNotes = true;
        p.subtitle = '';
        p.description = '';
        p.details = {};
        if (Array.isArray(p.gallery)) {
          p.gallery.forEach(function (pl) {
            if (!pl) return;
            pl.plateTitle = '';
            pl.caption = '';
          });
        }
      }
    });
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          config: config,
          projects: projects,
        })
      );
    } catch (_err) {
      // Ignore storage quota issues
    }
  }

  function deepMerge(target, source) {
    if (!source || typeof source !== 'object') return target;
    Object.keys(source).forEach(function (key) {
      var val = source[key];
      if (Array.isArray(val)) {
        target[key] = deepClone(val);
      } else if (val && typeof val === 'object') {
        if (!target[key] || typeof target[key] !== 'object') {
          target[key] = {};
        }
        deepMerge(target[key], val);
      } else if (val !== undefined) {
        target[key] = val;
      }
    });
    return target;
  }

  /* ------------------------------------------------------------------------
     Utilities & Sanitization
  ------------------------------------------------------------------------ */

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeHref(url) {
    if (!url || typeof url !== 'string') return '';
    var trimmed = url.trim();
    if (!trimmed) return '';
    var lower = trimmed.toLowerCase();
    if (
      lower.indexOf('javascript:') === 0 ||
      lower.indexOf('vbscript:') === 0 ||
      (lower.indexOf('data:') === 0 &&
        lower.indexOf('data:image/') !== 0 &&
        lower.indexOf('data:video/') !== 0 &&
        lower.indexOf('data:application/pdf') !== 0)
    ) {
      return '';
    }
    return trimmed;
  }

  function resolveMediaSrc(raw) {
    if (!raw || typeof raw !== 'string') return '';
    var trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.indexOf('idb://') === 0) {
      var key = trimmed.slice(6);
      return state.mediaCache[key] || '';
    }
    if (trimmed.indexOf('fs://') === 0) {
      var mediaId = trimmed.slice(5);
      return (
        state.cloudMediaCache[mediaId] ||
        (window.PortfolioCloud && window.PortfolioCloud.getCachedMedia
          ? window.PortfolioCloud.getCachedMedia(mediaId)
          : '')
      );
    }
    return sanitizeHref(trimmed);
  }

  function isIdbRef(raw) {
    return typeof raw === 'string' && raw.indexOf('idb://') === 0;
  }

  function isFsRef(raw) {
    return typeof raw === 'string' && raw.indexOf('fs://') === 0;
  }

  function isInternalRef(raw) {
    return isIdbRef(raw) || isFsRef(raw);
  }

  function getVideoEmbedInfo(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    var trimmed = rawUrl.trim();
    if (!trimmed) return null;

    var ytMatch = trimmed.match(
      /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
    );
    if (ytMatch && ytMatch[1]) {
      return {
        provider: 'youtube',
        embedUrl:
          'https://www.youtube.com/embed/' +
          ytMatch[1] +
          '?rel=0&modestbranding=1&playsinline=1',
      };
    }

    var vimeoMatch = trimmed.match(
      /(?:vimeo\.com\/(?:video\/)?|player\.vimeo\.com\/video\/)(\d{6,12})/
    );
    if (vimeoMatch && vimeoMatch[1]) {
      return {
        provider: 'vimeo',
        embedUrl:
          'https://player.vimeo.com/video/' +
          vimeoMatch[1] +
          '?title=0&byline=0&portrait=0',
      };
    }

    return null;
  }

  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '00:00';
    var mins = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    return (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  function getPlateImages(plate) {
    if (!plate) return [];
    if (Array.isArray(plate.images) && plate.images.length) {
      return plate.images.filter(Boolean);
    }
    return plate.src ? [plate.src] : [];
  }

  function setPlateImages(plate, images) {
    var list = Array.isArray(images) ? images.filter(Boolean) : [];
    plate.images = list;
    plate.src = list.length ? list[0] : '';
  }

  var FRAME_RATIO_OPTIONS = [
    { key: '4-5', value: 'portrait-4x5', label: '세로 (4:5)' },
    { key: '3-4', value: 'portrait-3x4', label: '세로 (3:4)' },
    { key: '4-3', value: 'landscape-4x3', label: '가로 (4:3)' },
    { key: '3-2', value: 'landscape-3x2', label: '가로 (3:2)' },
    { key: '16-9', value: 'wide-16x9', label: '가로 (16:9)' },
  ];

  function getFrameRatioInfo(value, isCover) {
    var v = String(value || '').toLowerCase();
    if (v === 'portrait-4x5' || v === '4-5' || v === '4:5') {
      return { key: '4-5', label: '4:5', isWide: false };
    }
    if (v === 'portrait-3x4' || v === '3-4' || v === '3:4') {
      return { key: '3-4', label: '3:4', isWide: false };
    }
    if (v === 'landscape-4x3' || v === '4-3' || v === '4:3') {
      return { key: '4-3', label: '4:3', isWide: false };
    }
    if (v === 'landscape-3x2' || v === '3-2' || v === '3:2') {
      return { key: '3-2', label: '3:2', isWide: false };
    }
    if (v === 'wide' || v === 'wide-16x9' || v === '16-9' || v === '16:9') {
      return { key: '16-9', label: '16:9', isWide: true };
    }
    if (v === 'landscape') {
      return isCover
        ? { key: '4-3', label: '4:3', isWide: false }
        : { key: '3-2', label: '3:2', isWide: false };
    }
    return isCover
      ? { key: '4-5', label: '4:5', isWide: false }
      : { key: '3-4', label: '3:4', isWide: false };
  }

  function isBeyondProject(p) {
    if (!p) return false;
    return Boolean(
      p.hideCraftNotes ||
        p.id === 'beyond' ||
        p.id === 'silent-poetry' ||
        (p.category || '').trim().toUpperCase() === 'BEYOND' ||
        (p.title || '').trim().toUpperCase() === 'BEYOND'
    );
  }

  function ensureStillProject() {
    var hasStill = projects.some(function (p) {
      return (
        p &&
        (p.id === 'still' || (p.category || '').trim().toUpperCase() === 'STILL')
      );
    });
    if (hasStill) return;
    var defaultStill = defaultProjects.find(function (p) {
      return p && p.id === 'still';
    });
    var stillItem = defaultStill
      ? deepClone(defaultStill)
      : {
          id: 'still',
          number: '04',
          category: 'STILL',
          categoryLabel: 'STILL',
          title: 'Still.',
          subtitle: 'Quiet elegance between light and shadow.',
          description:
            '빛과 그림자의 경계에서 피어나는 절제된 아름다움과 고요한 우아함을 담아냈습니다.',
          coverImage: '',
          coverAlt: 'Still editorial study cover',
          coverOrientation: 'portrait',
          details: {
            intent: '',
            concept: '',
            lighting:
              '빛과 그림자의 강한 대비를 활용하여 인물의 입체감을 살리고, 드레스 특유의 은은한 광택과 질감을 강조했습니다.',
            direction:
              '절제된 표정과 자연스러운 시선 처리, 유연한 몸의 곡선을 통해 무심하면서도 세련된 분위기를 연출했습니다.',
            colorRetouching:
              '채도를 낮춘 차분한 색감과 빈티지한 질감을 중심으로, 인물의 피부와 드레스의 디테일이 자연스럽게 드러나도록 표현했습니다.',
            equipment: '',
            role: '',
          },
          gallery: [],
        };
    var beyondIdx = projects.findIndex(function (p) {
      return isBeyondProject(p);
    });
    if (beyondIdx !== -1) {
      if (projects[beyondIdx].number === '04') {
        projects[beyondIdx].number = '05';
      }
      projects.splice(beyondIdx, 0, stillItem);
    } else {
      projects.push(stillItem);
    }
  }

  function buildRatioOptionsHtml(currentValue, isCover) {
    var currentKey = getFrameRatioInfo(currentValue, isCover).key;
    return FRAME_RATIO_OPTIONS.map(function (opt) {
      return (
        '<option value="' +
        opt.value +
        '"' +
        (currentKey === opt.key ? ' selected' : '') +
        '>' +
        opt.label +
        '</option>'
      );
    }).join('');
  }

  function renderArchivalPlate(title, subtitle) {
    return (
      '<div class="archival-plate">' +
      '<span class="archival-vertical-line" aria-hidden="true"></span>' +
      '<p class="archival-plate-title">' +
      escapeHtml(title) +
      '</p>' +
      '<p class="archival-plate-sub">' +
      escapeHtml(subtitle) +
      '</p>' +
      '<span class="archival-vertical-line" aria-hidden="true"></span>' +
      '</div>'
    );
  }

  function getFilteredProjects(category) {
    if (!category || category === 'ALL') return projects;
    return projects.filter(function (p) {
      return (p.category || '').toUpperCase() === category.toUpperCase();
    });
  }

  function isAdminAuthenticated() {
    try {
      return window.sessionStorage.getItem(SESSION_KEY) === 'authenticated';
    } catch (_err) {
      return false;
    }
  }

  function setAdminAuthenticated(authed) {
    try {
      if (authed) {
        window.sessionStorage.setItem(SESSION_KEY, 'authenticated');
      } else {
        window.sessionStorage.removeItem(SESSION_KEY);
      }
    } catch (_err) {
      // Ignore sessionStorage error
    }
  }

  /* ------------------------------------------------------------------------
     Routing
  ------------------------------------------------------------------------ */

  function parseRoute() {
    var rawHash = window.location.hash || '#/home';
    var cleaned = rawHash.replace(/^#\/?/, '');
    var parts = cleaned.split('/').filter(Boolean);

    if (parts.length === 0 || parts[0] === 'home') {
      return { name: 'home' };
    }
    if (parts[0] === 'works') {
      if (parts.length >= 2) {
        return { name: 'project', id: decodeURIComponent(parts.slice(1).join('/')) };
      }
      return { name: 'works' };
    }
    if (parts[0] === 'about') {
      return { name: 'about' };
    }
    if (parts[0] === 'film') {
      return { name: 'film' };
    }
    if (parts[0] === 'contact') {
      return { name: 'contact' };
    }
    if (parts[0] === 'admin') {
      return { name: 'admin' };
    }
    return { name: 'home' };
  }

  function updateActiveNav(routeName) {
    var activeKey = routeName === 'project' ? 'works' : routeName;
    var allLinks = document.querySelectorAll('.nav-link, .mobile-nav-link');
    allLinks.forEach(function (link) {
      var target = link.getAttribute('data-route');
      if (target === activeKey) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      } else {
        link.classList.remove('is-active');
        link.removeAttribute('aria-current');
      }
    });
    if (mobileAdminBtn) {
      mobileAdminBtn.classList.toggle('is-active', routeName === 'admin');
    }
  }

  /* ------------------------------------------------------------------------
     Public Section Renderers
  ------------------------------------------------------------------------ */

  function renderHeroSection() {
    var hero = config.hero || {};
    var heroSrc = resolveMediaSrc(hero.image);
    var mediaHtml = heroSrc
      ? '<img src="' +
        escapeHtml(heroSrc) +
        '" alt="' +
        escapeHtml(hero.imageAlt || 'Featured Portrait') +
        '" loading="eager" />'
      : renderArchivalPlate(
          hero.placeholderTitle || 'Featured Portrait · Classical Dress Study',
          hero.placeholderSubtitle || 'ARCHIVAL PLATE'
        );

    return (
      '<section class="hero-section" aria-label="Introduction">' +
      '<div class="hero-content">' +
      '<p class="kicker">' +
      escapeHtml(hero.kicker || 'THE ART OF SEEING') +
      '</p>' +
      '<h1 class="hero-title">' +
      '<span class="hero-title-line">' +
      escapeHtml(hero.titleRegular || 'Beyond') +
      '</span>' +
      '<span class="hero-title-line hero-title-italic">' +
      escapeHtml(hero.titleItalic || 'the Frame.') +
      '</span>' +
      '</h1>' +
      '<div class="hairline-rule hero-divider" aria-hidden="true"></div>' +
      '<p class="hero-subtitle">' +
      escapeHtml(
        hero.description || 'A collection of quiet moments,\ntimeless beauty and untold stories.'
      ) +
      '</p>' +
      '<button type="button" class="btn-outline" id="hero-view-works-btn">' +
      escapeHtml(hero.ctaLabel || 'VIEW MY WORKS') +
      ' <span aria-hidden="true">→</span>' +
      '</button>' +
      '</div>' +
      '<div class="hero-visual">' +
      '<div class="hero-frame">' +
      mediaHtml +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderWorksListMarkup(filtered, options) {
    if (!filtered.length) {
      return '<p class="works-empty">No works currently catalogued in this category.</p>';
    }

    var isHomePreview = Boolean(options && options.homePreview);
    if (!isHomePreview && (state.activeCategory || '').toUpperCase() === 'BEYOND') {
      var beyondSlides = [];
      var beyondCards = [];
      filtered.forEach(function (project) {
        var coverSrc = resolveMediaSrc(project.coverImage);
        if (coverSrc) {
          var coverIdx = beyondSlides.length;
          beyondSlides.push({
            src: coverSrc,
            alt: project.coverAlt || 'BEYOND',
            title: '',
            caption: '',
          });
          var cRatio = getFrameRatioInfo(project.coverOrientation, true);
          beyondCards.push(
            '<button type="button" class="beyond-photo-card beyond-photo-card--ratio-' +
              cRatio.key +
              '" data-lightbox-index="' +
              coverIdx +
              '" aria-label="Open photo in full-screen viewer">' +
              '<img src="' +
              escapeHtml(coverSrc) +
              '" alt="' +
              escapeHtml(project.coverAlt || 'BEYOND') +
              '" loading="lazy" />' +
              '</button>'
          );
        }
        if (Array.isArray(project.gallery)) {
          project.gallery.forEach(function (plate) {
            var pRatio = getFrameRatioInfo(plate && plate.orientation, false);
            getPlateImages(plate).forEach(function (rawSrc) {
              var resolved = resolveMediaSrc(rawSrc);
              if (!resolved) return;
              var slideIdx = beyondSlides.length;
              beyondSlides.push({
                src: resolved,
                alt: (plate && plate.alt) || 'BEYOND',
                title: '',
                caption: '',
              });
              beyondCards.push(
                '<button type="button" class="beyond-photo-card beyond-photo-card--ratio-' +
                  pRatio.key +
                  '" data-lightbox-index="' +
                  slideIdx +
                  '" aria-label="Open photo in full-screen viewer">' +
                  '<img src="' +
                  escapeHtml(resolved) +
                  '" alt="' +
                  escapeHtml((plate && plate.alt) || 'BEYOND') +
                  '" loading="lazy" />' +
                  '</button>'
              );
            });
          });
        }
      });
      state.lightboxSlides = beyondSlides;
      if (!beyondCards.length) {
        return '<p class="works-empty">No photos currently uploaded in BEYOND.</p>';
      }
      return '<div class="beyond-photo-gallery reveal-fade">' + beyondCards.join('') + '</div>';
    }

    return filtered
      .map(function (project, index) {
        var isReversed = index % 2 === 1;
        var rowClass = 'work-row' + (isReversed ? ' is-reversed' : '');
        var mediaReveal = isReversed ? 'reveal-from-right' : 'reveal-from-left';
        var coverRatio = getFrameRatioInfo(project.coverOrientation, true);
        var frameClass =
          'work-image-link work-image-link--ratio-' + coverRatio.key;
        var projectUrl = '#/works/' + encodeURIComponent(project.id);
        var coverSrc = resolveMediaSrc(project.coverImage);
        var slideImages = [];
        var seenSrc = {};
        if (coverSrc && !seenSrc[coverSrc]) {
          seenSrc[coverSrc] = true;
          slideImages.push({
            src: coverSrc,
            alt: project.coverAlt || project.title,
          });
        }
        if (Array.isArray(project.gallery)) {
          project.gallery.forEach(function (plate, pIdx) {
            var pImages = getPlateImages(plate);
            pImages.forEach(function (rawSrc, iIdx) {
              var pSrc = resolveMediaSrc(rawSrc);
              if (pSrc && !seenSrc[pSrc]) {
                seenSrc[pSrc] = true;
                slideImages.push({
                  src: pSrc,
                  alt:
                    (plate && plate.alt) ||
                    project.title + ' ' + (pIdx + 1) + '-' + (iIdx + 1),
                });
              }
            });
          });
        }

        var mediaContent = '';
        if (slideImages.length > 1) {
          mediaContent =
            '<div class="work-slideshow" data-work-slideshow>' +
            slideImages
              .map(function (img, sIdx) {
                return (
                  '<img src="' +
                  escapeHtml(img.src) +
                  '" alt="' +
                  escapeHtml(img.alt) +
                  '" class="work-slide-img' +
                  (sIdx === 0 ? ' is-active' : '') +
                  '" loading="' +
                  (sIdx === 0 ? 'eager' : 'lazy') +
                  '" />'
                );
              })
              .join('') +
            '<div class="work-slide-dots" aria-hidden="true">' +
            slideImages
              .map(function (_img, sIdx) {
                return (
                  '<span class="work-slide-dot' +
                  (sIdx === 0 ? ' is-active' : '') +
                  '"></span>'
                );
              })
              .join('') +
            '</div>' +
            '</div>';
        } else if (slideImages.length === 1) {
          mediaContent =
            '<img src="' +
            escapeHtml(slideImages[0].src) +
            '" alt="' +
            escapeHtml(slideImages[0].alt) +
            '" loading="lazy" />';
        } else {
          mediaContent = renderArchivalPlate(
            project.title || 'Untitled Study',
            'ARCHIVE PLATE ' + escapeHtml(project.number || String(index + 1).padStart(2, '0'))
          );
        }

        return (
          '<article class="' +
          rowClass +
          '">' +
          '<div class="work-media ' +
          mediaReveal +
          '">' +
          '<a href="' +
          projectUrl +
          '" class="' +
          frameClass +
          '" aria-label="View ' +
          escapeHtml(project.title) +
          '">' +
          mediaContent +
          '</a>' +
          '</div>' +
          '<div class="work-info reveal-fade reveal-delayed">' +
          '<p class="work-meta">' +
          escapeHtml(project.number || '') +
          ' — ' +
          escapeHtml(project.categoryLabel || project.category || '') +
          '</p>' +
          '<h3 class="work-title">' +
          '<a href="' +
          projectUrl +
          '" class="work-title-link">' +
          escapeHtml(project.title) +
          '</a>' +
          '</h3>' +
          (isBeyondProject(project)
            ? ''
            : '<div class="hairline-rule work-divider" aria-hidden="true"></div>' +
              '<p class="work-subtitle">' +
              escapeHtml(project.subtitle || '') +
              '</p>' +
              '<p class="work-description">' +
              escapeHtml(project.description || '') +
              '</p>') +
          '<a href="' +
          projectUrl +
          '" class="text-link-arrow">VIEW PROJECT <span aria-hidden="true">→</span></a>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function renderWorksSection(options) {
    var worksCfg = config.worksSection || {};
    var categories = worksCfg.categories || [
      'ALL',
      'PYGMALION',
      'REFLECTION',
      'IN BLOOM',
      'STILL',
      'BEYOND',
    ];
    var isHomePreview = Boolean(options && options.homePreview);
    var filtered = isHomePreview
      ? projects.slice(0, 2)
      : getFilteredProjects(state.activeCategory);
    var standaloneClass = options && options.standalone ? ' works-section--standalone' : '';
    var sectionId = options && options.id ? ' id="' + options.id + '"' : '';

    var filterBarHtml = isHomePreview
      ? ''
      : '<div class="filter-bar reveal-fade" role="group" aria-label="Filter works by category">' +
        categories
          .map(function (cat) {
            var activeClass = state.activeCategory === cat ? ' is-active' : '';
            return (
              '<button type="button" class="filter-btn' +
              activeClass +
              '" data-category="' +
              escapeHtml(cat) +
              '" aria-pressed="' +
              (state.activeCategory === cat ? 'true' : 'false') +
              '">' +
              escapeHtml(cat) +
              '</button>'
            );
          })
          .join('') +
        '</div>';

    var moreLinkHtml = isHomePreview
      ? '<div class="reveal-fade" style="text-align:center;margin-top:clamp(4.5rem,7vw,6.5rem);">' +
        '<a href="#/works" class="btn-outline">VIEW ALL WORKS <span aria-hidden="true">→</span></a>' +
        '</div>'
      : '';

    return (
      '<section class="works-section' +
      standaloneClass +
      '"' +
      sectionId +
      ' aria-label="Selected Works">' +
      '<header class="section-header-centered reveal-fade">' +
      '<p class="kicker">' +
      escapeHtml(worksCfg.kicker || 'THE PHOTOGRAPHIC COLLECTION') +
      '</p>' +
      '<h2 class="page-title">' +
      escapeHtml(worksCfg.titleRegular || 'Selected') +
      ' <span class="serif-italic">' +
      escapeHtml(worksCfg.titleItalic || 'Works.') +
      '</span></h2>' +
      '</header>' +
      filterBarHtml +
      '<div class="works-list" id="works-list">' +
      renderWorksListMarkup(filtered, { homePreview: isHomePreview }) +
      '</div>' +
      moreLinkHtml +
      '</section>'
    );
  }

  function renderAboutSection() {
    var about = config.about || {};
    var profileSrc = resolveMediaSrc(about.profileImage);
    var portraitHtml = profileSrc
      ? '<img src="' +
        escapeHtml(profileSrc) +
        '" alt="' +
        escapeHtml(about.profileImageAlt || 'Han Seungyeon') +
        '" loading="lazy" />'
      : renderArchivalPlate(
          about.profilePlaceholderTitle || 'Photographer Portrait · Studio Archive',
          about.profilePlaceholderSubtitle || 'BEHIND THE LENS'
        );

    var bioHtml = (about.bioParagraphs || [])
      .map(function (p) {
        return '<p>' + escapeHtml(p) + '</p>';
      })
      .join('');

    var skillsHtml = (about.skills || [])
      .map(function (skill) {
        return '<div class="skill-item">' + escapeHtml(skill) + '</div>';
      })
      .join('');

    var expHtml = (about.experiences || [])
      .map(function (exp) {
        return (
          '<div class="experience-item">' +
          '<h4 class="experience-item-title">' +
          escapeHtml(exp.title) +
          '</h4>' +
          (exp.subtitle
            ? '<p class="experience-item-sub">' + escapeHtml(exp.subtitle) + '</p>'
            : '') +
          '<p class="experience-item-desc">' +
          escapeHtml(exp.description) +
          '</p>' +
          '</div>'
        );
      })
      .join('');

    var toolsHtml =
      about.equipment && about.equipment.length
        ? '<div class="about-block">' +
          '<h3 class="about-block-label">' +
          escapeHtml(about.equipmentLabel || 'TOOLS & WORKFLOW') +
          '</h3>' +
          '<ul class="tools-list">' +
          about.equipment
            .map(function (item) {
              return '<li>' + escapeHtml(item) + '</li>';
            })
            .join('') +
          '</ul>' +
          '</div>'
        : '';

    var edu = about.education || {};

    return (
      '<section class="about-band" aria-label="About the Photographer">' +
      '<div class="about-section">' +
      '<div class="about-media reveal-from-left">' +
      '<div class="about-portrait-frame">' +
      portraitHtml +
      '</div>' +
      '</div>' +
      '<div class="about-content reveal-fade">' +
      '<p class="kicker">' +
      escapeHtml(about.kicker || 'BEHIND THE LENS') +
      '</p>' +
      '<h2 class="page-title">' +
      escapeHtml(about.titleRegular || 'The') +
      ' <span class="serif-italic">' +
      escapeHtml(about.titleItalic || 'Photographer.') +
      '</span></h2>' +
      '<div class="about-identity">' +
      '<p class="about-name">' +
      escapeHtml(about.name || 'Han Seungyeon') +
      '</p>' +
      '<p class="about-role">' +
      escapeHtml(about.role || 'Photographer & Visual Creator') +
      '</p>' +
      '</div>' +
      '<div class="about-bio">' +
      bioHtml +
      '</div>' +
      '<div class="about-block">' +
      '<h3 class="about-block-label">' +
      escapeHtml(edu.label || 'EDUCATION') +
      '</h3>' +
      '<p class="education-school">' +
      escapeHtml(edu.school || 'JEI UNIVERSITY') +
      '</p>' +
      '<p class="education-major">' +
      escapeHtml(edu.major || 'PHOTO · VIDEO · MEDIA') +
      '</p>' +
      '</div>' +
      '<div class="about-block">' +
      '<h3 class="about-block-label">' +
      escapeHtml(about.skillsLabel || 'PROFESSIONAL SKILLS') +
      '</h3>' +
      '<div class="skills-grid">' +
      skillsHtml +
      '</div>' +
      '</div>' +
      '<div class="about-block">' +
      '<h3 class="about-block-label">' +
      escapeHtml(about.experienceLabel || 'EXPERIENCE') +
      '</h3>' +
      '<div class="experience-list">' +
      expHtml +
      '</div>' +
      '</div>' +
      toolsHtml +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderFilmSection(options) {
    var videoOnly = Boolean(options && options.videoOnly);
    var film = config.film || {};
    var videoSrc = resolveMediaSrc(film.videoUrl);
    var posterSrc = resolveMediaSrc(film.posterUrl);
    var embedInfo = getVideoEmbedInfo(film.videoUrl);
    var hasVideo = Boolean(embedInfo || videoSrc);

    var playerInner = embedInfo
      ? '<div class="film-aspect-box">' +
        '<iframe class="film-embed-iframe" src="' +
        escapeHtml(embedInfo.embedUrl) +
        '" title="' +
        escapeHtml((film.titleRegular || 'Through') + ' ' + (film.titleItalic || 'My Lens')) +
        '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>' +
        '</div>'
      : hasVideo
      ? '<div class="film-aspect-box">' +
        '<video id="portfolio-film-video" class="film-video" playsinline preload="metadata"' +
        (posterSrc ? ' poster="' + escapeHtml(posterSrc) + '"' : '') +
        '>' +
        '<source src="' +
        escapeHtml(videoSrc) +
        '" />' +
        '</video>' +
        '</div>' +
        '<div class="film-controls" id="film-controls">' +
        '<button type="button" class="film-ctrl-btn" id="film-play-btn" aria-label="Play video">PLAY</button>' +
        '<div class="film-seek-wrap">' +
        '<input type="range" class="film-range" id="film-seek-range" min="0" max="100" value="0" step="0.1" aria-label="Seek video" />' +
        '<span class="film-time" id="film-time-display">00:00 / 00:00</span>' +
        '</div>' +
        '<div class="film-volume-wrap">' +
        '<button type="button" class="film-ctrl-btn" id="film-mute-btn" aria-label="Mute or unmute">SOUND</button>' +
        '<input type="range" class="film-range film-volume-range" id="film-volume-range" min="0" max="1" value="1" step="0.05" aria-label="Volume" />' +
        '</div>' +
        '<button type="button" class="film-ctrl-btn" id="film-fullscreen-btn" aria-label="Toggle fullscreen">FULLSCREEN</button>' +
        '</div>'
      : '<div class="film-aspect-box">' +
        renderArchivalPlate(
          film.placeholderSublabel || 'Portfolio Film · Ready for Screening',
          film.placeholderLabel || '16 : 9 MOTION ARCHIVE'
        ) +
        '</div>';

    if (videoOnly) {
      return (
        '<section class="film-section film-section--home" aria-label="Portfolio Film">' +
        '<div class="film-player-shell film-player-shell--home reveal-fade">' +
        playerInner +
        '</div>' +
        '</section>'
      );
    }

    return (
      '<section class="film-section" aria-label="Portfolio Film">' +
      '<header class="section-header-centered reveal-fade">' +
      '<p class="kicker">' +
      escapeHtml(film.kicker || 'MOTION & STORY') +
      '</p>' +
      '<h2 class="page-title">' +
      escapeHtml(film.titleRegular || 'Through') +
      ' <span class="serif-italic">' +
      escapeHtml(film.titleItalic || 'My Lens.') +
      '</span></h2>' +
      '</header>' +
      '<div class="film-player-shell reveal-fade">' +
      playerInner +
      '</div>' +
      '<p class="film-quote reveal-fade">' +
      escapeHtml(film.quote || 'Every frame tells a story.') +
      '</p>' +
      '<p class="film-korean-sub reveal-fade">' +
      escapeHtml(film.koreanSubtitle || '사진이 완성되기까지, 그 순간의 기록.') +
      '</p>' +
      '</section>'
    );
  }

  function renderContactSection() {
    var contact = config.contact || {};
    var safeInstagramUrl = sanitizeHref(contact.instagramUrl || '');
    var safeResumeUrl = resolveMediaSrc(contact.resumeUrl || '');

    var emailRow = contact.email
      ? '<a href="mailto:' +
        escapeHtml(contact.email) +
        '" class="contact-value">' +
        escapeHtml(contact.email) +
        '</a>'
      : '<span class="contact-value contact-value--pending">등록 예정 · Email to be updated</span>';

    var instagramRow =
      safeInstagramUrl && contact.instagramHandle
        ? '<a href="' +
          escapeHtml(safeInstagramUrl) +
          '" target="_blank" rel="noopener noreferrer" class="contact-value">' +
          escapeHtml(contact.instagramHandle) +
          '</a>'
        : safeInstagramUrl
        ? '<a href="' +
          escapeHtml(safeInstagramUrl) +
          '" target="_blank" rel="noopener noreferrer" class="contact-value">' +
          escapeHtml(safeInstagramUrl) +
          '</a>'
        : '<span class="contact-value contact-value--pending">등록 예정 · Instagram to be updated</span>';

    var phoneRow = contact.phone
      ? '<a href="tel:' +
        escapeHtml(contact.phone.replace(/[^+\d]/g, '')) +
        '" class="contact-value">' +
        escapeHtml(contact.phone) +
        '</a>'
      : '<span class="contact-value contact-value--pending">등록 예정 · Phone to be updated</span>';

    var resumeControl = safeResumeUrl
      ? '<a href="' +
        escapeHtml(safeResumeUrl) +
        '" download="' +
        escapeHtml(contact.resumeFileName || 'HanSeungyeon_Resume.pdf') +
        '" class="btn-outline">' +
        escapeHtml(contact.resumeLabel || 'DOWNLOAD RESUME') +
        ' <span aria-hidden="true">↓</span></a>'
      : '<button type="button" class="btn-outline btn-outline--muted" id="resume-pending-btn">' +
        escapeHtml(contact.resumeLabel || 'DOWNLOAD RESUME') +
        ' <span aria-hidden="true">↓</span></button>' +
        '<p class="resume-note" id="resume-note" aria-live="polite"></p>';

    return (
      '<section class="contact-section" aria-label="Contact">' +
      '<div class="contact-inner reveal-fade">' +
      '<p class="kicker">' +
      escapeHtml(contact.kicker || 'GET IN TOUCH') +
      '</p>' +
      '<h2 class="contact-title">' +
      '<span class="contact-title-line">' +
      escapeHtml(contact.titleRegular || "Let's Create") +
      '</span>' +
      '<span class="contact-title-line serif-italic">' +
      escapeHtml(contact.titleItalic || 'Something Timeless.') +
      '</span>' +
      '</h2>' +
      '<p class="contact-subtitle-en">' +
      escapeHtml(contact.englishSubtitle || 'New stories begin with a conversation.') +
      '</p>' +
      '<p class="contact-subtitle-kr">' +
      escapeHtml(contact.koreanSubtitle || '새로운 아름다움을 함께 만들어가고 싶습니다.') +
      '</p>' +
      '<div class="contact-list">' +
      '<div class="contact-row"><span class="contact-label">EMAIL</span>' +
      emailRow +
      '</div>' +
      '<div class="contact-row"><span class="contact-label">INSTAGRAM</span>' +
      instagramRow +
      '</div>' +
      '<div class="contact-row"><span class="contact-label">PHONE</span>' +
      phoneRow +
      '</div>' +
      '</div>' +
      '<div class="resume-action-wrap">' +
      resumeControl +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderProjectDetailPage(projectId) {
    var projectIndex = projects.findIndex(function (p) {
      return p.id === projectId;
    });

    if (projectIndex === -1) {
      return (
        '<section class="detail-page view-transition">' +
        '<header class="detail-hero">' +
        '<p class="detail-kicker">ARCHIVE NOTICE</p>' +
        '<h1 class="detail-title">Project Not Found.</h1>' +
        '<p class="detail-lead-kr">요청하신 작품을 찾을 수 없습니다. 전체 작품 갤러리에서 다른 컬렉션을 감상해 주세요.</p>' +
        '</header>' +
        '<div style="text-align:center;">' +
        '<a href="#/works" class="btn-outline">BACK TO WORKS <span aria-hidden="true">→</span></a>' +
        '</div>' +
        '</section>'
      );
    }

    var project = projects[projectIndex];
    var prevProject = projects[(projectIndex - 1 + projects.length) % projects.length];
    var nextProject = projects[(projectIndex + 1) % projects.length];
    var details = project.details || {};
    var isBeyond = isBeyondProject(project);
    var hideCraftNotes = isBeyond;
    var gallery = Array.isArray(project.gallery) ? project.gallery : [];
    var coverSrc = resolveMediaSrc(project.coverImage);

    var slides = [
      {
        src: coverSrc,
        alt: project.coverAlt || project.title,
        title: isBeyond ? '' : project.title + ' — Key Plate',
        caption: isBeyond ? '' : project.description || project.subtitle || '',
      },
    ];
    var plateStartSlideIdx = [];
    gallery.forEach(function (item, gIdx) {
      plateStartSlideIdx.push(slides.length);
      var itemImgs = getPlateImages(item);
      if (itemImgs.length) {
        itemImgs.forEach(function (rawImg, iIdx) {
          slides.push({
            src: resolveMediaSrc(rawImg),
            alt:
              (item.alt || project.title) +
              (itemImgs.length > 1 ? ' (' + (iIdx + 1) + '/' + itemImgs.length + ')' : ''),
            title: isBeyond
              ? ''
              : (item.plateTitle || project.title + ' Plate ' + (gIdx + 1)) +
                (itemImgs.length > 1 ? ' · ' + (iIdx + 1) + '/' + itemImgs.length : ''),
            caption: isBeyond ? '' : item.caption || '',
          });
        });
      } else {
        slides.push({
          src: '',
          alt: item.alt || project.title,
          title: isBeyond ? '' : item.plateTitle || project.title,
          caption: isBeyond ? '' : item.caption || '',
        });
      }
    });
    state.lightboxSlides = slides;

    var coverRatioInfo = getFrameRatioInfo(project.coverOrientation, true);
    var coverFrameClass =
      'detail-cover-frame detail-cover-frame--ratio-' + coverRatioInfo.key;
    var coverVisual = coverSrc
      ? '<img src="' +
        escapeHtml(coverSrc) +
        '" alt="' +
        escapeHtml(project.coverAlt || project.title) +
        '" loading="eager" />'
      : renderArchivalPlate(
          project.title + ' · Key Plate',
          'COLLECTION ' + escapeHtml(project.number || '')
        );

    var notePairs = [
      [
        { label: 'INTENT · 작품 제작 의도', value: details.intent },
        { label: 'CONCEPT · 촬영 콘셉트', value: details.concept },
      ],
      [
        { label: 'LIGHTING · 조명 활용', value: details.lighting },
        { label: 'DIRECTION · 인물 및 포즈 연출', value: details.direction },
      ],
      [
        { label: 'RETOUCHING · 색보정 및 리터칭', value: details.colorRetouching },
        { label: 'EQUIPMENT & ROLE · 장비 및 제작 역할', value: details.role },
      ],
    ];

    function buildFrameMediaHtml(plate, idx, frameClass) {
      var ratioInfo = getFrameRatioInfo(plate.orientation, false);
      var startIdx = plateStartSlideIdx[idx] || 0;
      var rawImages = getPlateImages(plate);
      var resolvedImages = rawImages
        .map(function (rawSrc, iIdx) {
          return {
            src: resolveMediaSrc(rawSrc),
            alt: (plate.alt || project.title) + (rawImages.length > 1 ? ' ' + (iIdx + 1) : ''),
            slideIdx: startIdx + iIdx,
          };
        })
        .filter(function (entry) {
          return Boolean(entry.src);
        });

      var captionTitle =
        (plate.plateTitle || (ratioInfo.isWide ? 'Wide Editorial Spread' : 'Plate ' + (idx + 1))) +
        (resolvedImages.length > 1 ? ' · ' + resolvedImages.length + ' PHOTOS' : '');

      var captionBar = isBeyond
        ? ''
        : '<div class="plate-caption-bar">' +
          '<span class="plate-caption-title">' +
          escapeHtml(captionTitle) +
          '</span>' +
          '<span class="plate-caption-hint">Click to enlarge</span>' +
          '</div>';

      if (resolvedImages.length > 1 && plate.frameMode === 'slide') {
        var slideshowHtml =
          '<div class="work-slideshow" data-work-slideshow>' +
          resolvedImages
            .map(function (img, sIdx) {
              return (
                '<img src="' +
                escapeHtml(img.src) +
                '" alt="' +
                escapeHtml(img.alt) +
                '" class="work-slide-img' +
                (sIdx === 0 ? ' is-active' : '') +
                '" loading="' +
                (sIdx === 0 ? 'eager' : 'lazy') +
                '" />'
              );
            })
            .join('') +
          '<div class="work-slide-dots" aria-hidden="true">' +
          resolvedImages
            .map(function (_img, sIdx) {
              return (
                '<span class="work-slide-dot' + (sIdx === 0 ? ' is-active' : '') + '"></span>'
              );
            })
            .join('') +
          '</div>' +
          '</div>';

        return (
          '<button type="button" class="detail-plate-trigger" data-lightbox-index="' +
          startIdx +
          '" aria-label="Open full-screen viewer for ' +
          escapeHtml(plate.plateTitle || project.title) +
          '">' +
          '<div class="spread-frame ' +
          frameClass +
          '">' +
          slideshowHtml +
          '</div>' +
          captionBar +
          '</button>'
        );
      }

      if (resolvedImages.length > 1) {
        var countAttr =
          resolvedImages.length === 2 ? '2' : resolvedImages.length === 3 ? '3' : '4';
        var gridCells = resolvedImages
          .map(function (img, iIdx) {
            return (
              '<button type="button" class="spread-multi-cell" data-lightbox-index="' +
              img.slideIdx +
              '" aria-label="Open photo ' +
              (iIdx + 1) +
              ' of ' +
              escapeHtml(plate.plateTitle || project.title) +
              ' in full-screen viewer">' +
              '<img src="' +
              escapeHtml(img.src) +
              '" alt="' +
              escapeHtml(img.alt) +
              '" loading="lazy" />' +
              '</button>'
            );
          })
          .join('');

        return (
          '<div class="spread-multi-wrap">' +
          '<div class="spread-multi-grid spread-multi-grid--' +
          countAttr +
          ' spread-multi-grid--ratio-' +
          ratioInfo.key +
          '">' +
          gridCells +
          '</div>' +
          captionBar +
          '</div>'
        );
      }

      var singleVisual = resolvedImages.length === 1
        ? '<img src="' +
          escapeHtml(resolvedImages[0].src) +
          '" alt="' +
          escapeHtml(resolvedImages[0].alt) +
          '" loading="lazy" />'
        : renderArchivalPlate(
            plate.plateTitle || 'Archival Plate ' + (idx + 1),
            ratioInfo.label + ' FORMAT'
          );

      return (
        '<button type="button" class="detail-plate-trigger" data-lightbox-index="' +
        startIdx +
        '" aria-label="Open full-screen viewer for ' +
        escapeHtml(plate.plateTitle || project.title) +
        '">' +
        '<div class="spread-frame ' +
        frameClass +
        '">' +
        singleVisual +
        '</div>' +
        captionBar +
        '</button>'
      );
    }

    var spreadsHtml = gallery
      .map(function (plate, idx) {
        var ratioInfo = getFrameRatioInfo(plate.orientation, false);
        var frameModifier = 'spread-frame--ratio-' + ratioInfo.key;
        var hasMultiGrid = getPlateImages(plate).length > 1 && plate.frameMode !== 'slide';
        var spreadModifier =
          ratioInfo.isWide || hasMultiGrid
            ? 'detail-wide-spread--full'
            : ratioInfo.key === '4-3' || ratioInfo.key === '3-2'
            ? 'detail-wide-spread--landscape'
            : 'detail-wide-spread--portrait';

        return (
          '<div class="detail-wide-spread ' +
          spreadModifier +
          ' reveal-fade">' +
          buildFrameMediaHtml(plate, idx, frameModifier) +
          '</div>'
        );
      })
      .join('');

    var ledgerItems = hideCraftNotes
      ? []
      : [
          { label: 'INTENT · 작품 제작 의도', value: details.intent },
          { label: 'CONCEPT · 촬영 콘셉트', value: details.concept },
          { label: 'LIGHTING · 조명 활용', value: details.lighting },
          { label: 'DIRECTION · 인물 및 포즈 연출', value: details.direction },
          { label: 'COLOR & RETOUCHING · 색보정 및 리터칭', value: details.colorRetouching },
          { label: 'EQUIPMENT · 촬영 장비', value: details.equipment },
          { label: 'ROLE · 직접 담당한 제작 역할', value: details.role },
        ].filter(function (item) {
          return Boolean(item.value);
        });

    var ledgerHtml = ledgerItems.length
      ? '<section class="production-ledger reveal-fade" aria-label="Production Notes">' +
        '<div class="production-ledger-header">' +
        '<p class="kicker">PRODUCTION ARCHIVE</p>' +
        '<h2 class="production-ledger-title">Photography &amp; <span class="serif-italic">Craft Notes.</span></h2>' +
        '</div>' +
        '<div class="production-grid">' +
        ledgerItems
          .map(function (item) {
            return (
              '<div class="detail-note-item">' +
              '<h3 class="detail-note-label">' +
              escapeHtml(item.label) +
              '</h3>' +
              '<p class="detail-note-text">' +
              escapeHtml(item.value) +
              '</p>' +
              '</div>'
            );
          })
          .join('') +
        '</div>' +
        '</section>'
      : '';

    return (
      '<article class="detail-page view-transition">' +
      '<header class="detail-hero">' +
      '<p class="detail-kicker">' +
      escapeHtml(project.number || '') +
      ' — ' +
      escapeHtml(project.categoryLabel || project.category || '') +
      '</p>' +
      '<h1 class="detail-title">' +
      escapeHtml(isBeyond ? 'BEYOND' : project.title) +
      '</h1>' +
      (isBeyond
        ? ''
        : '<p class="detail-subtitle">' +
          escapeHtml(project.subtitle || '') +
          '</p>' +
          '<div class="hairline-rule hairline-rule--centered" aria-hidden="true"></div>' +
          '<p class="detail-lead-kr">' +
          escapeHtml(project.description || '') +
          '</p>') +
      '</header>' +
      '<div class="detail-cover-wrap reveal-fade">' +
      '<button type="button" class="detail-plate-trigger" data-lightbox-index="0" aria-label="Open cover photograph in full-screen viewer">' +
      '<div class="' +
      coverFrameClass +
      '">' +
      coverVisual +
      '</div>' +
      (isBeyond
        ? ''
        : '<div class="plate-caption-bar">' +
          '<span class="plate-caption-title">COLLECTION ' +
          escapeHtml(project.number || '') +
          ' · KEY PLATE</span>' +
          '<span class="plate-caption-hint">Click to enlarge</span>' +
          '</div>') +
      '</button>' +
      '</div>' +
      '<section class="detail-spreads" aria-label="Project Gallery">' +
      spreadsHtml +
      '</section>' +
      ledgerHtml +
      '<nav class="detail-bottom-nav" aria-label="Project Navigation">' +
      '<a href="#/works/' +
      encodeURIComponent(prevProject.id) +
      '" class="detail-nav-link detail-nav-link--prev"><span aria-hidden="true">←</span> PREVIOUS PROJECT</a>' +
      '<a href="#/works" class="detail-nav-link detail-nav-link--center">BACK TO WORKS</a>' +
      '<a href="#/works/' +
      encodeURIComponent(nextProject.id) +
      '" class="detail-nav-link detail-nav-link--next">NEXT PROJECT <span aria-hidden="true">→</span></a>' +
      '</nav>' +
      '</article>'
    );
  }

  /* ------------------------------------------------------------------------
     ADMIN PAGE (#/admin) — Gate + Media & Works Management
  ------------------------------------------------------------------------ */

  function renderAdminGatePage() {
    return (
      '<section class="admin-gate-section view-transition" aria-label="Admin Authentication">' +
      '<div class="admin-modal-card" style="max-width:none;">' +
      '<p class="kicker">ARCHIVE MANAGEMENT</p>' +
      '<h1 class="admin-modal-title">Admin <span class="serif-italic">Access.</span></h1>' +
      '<p class="admin-modal-desc">포트폴리오 이미지 업로드 및 관리를 위해 비밀번호를 입력해 주세요.</p>' +
      '<form id="admin-page-gate-form" class="admin-auth-form" novalidate>' +
      '<label class="admin-field-label" for="admin-page-passcode">PASSCODE</label>' +
      '<input type="password" id="admin-page-passcode" class="admin-input admin-input--centered" inputmode="numeric" placeholder="••••" required />' +
      '<p class="admin-error-msg" id="admin-page-error" role="alert"></p>' +
      '<div class="admin-modal-buttons">' +
      '<button type="submit" class="btn-outline">UNLOCK ARCHIVE <span aria-hidden="true">→</span></button>' +
      '<a href="#/home" class="btn-outline btn-outline--muted">RETURN HOME</a>' +
      '</div>' +
      '</form>' +
      '</div>' +
      '</section>'
    );
  }

  function renderAdminHomeTab() {
    var hero = config.hero || {};
    var heroSrc = resolveMediaSrc(hero.image);

    return (
      '<section class="admin-panel" aria-label="HOME 메인 사진 및 문구 수정">' +
      '<div class="admin-panel-head">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">HOME · 메인 화면</p>' +
      '<h2 class="admin-panel-title">Beyond <span class="serif-italic">the Frame.</span></h2>' +
      '<p class="admin-panel-sub">HOME 화면 오른쪽 메인 대표 사진과 왼쪽 문구를 수정합니다.</p>' +
      '</div>' +
      '<div class="admin-grid-2">' +
      '<div>' +
      '<p class="admin-field-label">HOME · 오른쪽 메인 대표 사진</p>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="hero">' +
      (heroSrc
        ? '<img src="' + escapeHtml(heroSrc) + '" alt="HOME 메인 대표 사진 미리보기" />'
        : renderArchivalPlate('HOME 메인 대표 사진', '3:4 세로 사진 권장')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="hero">' +
      '<input type="file" accept="image/*" data-file-target="hero" aria-label="HOME 메인 사진 업로드" />' +
      '<p class="admin-dropzone-text">메인 사진 클릭 또는 끌어다 놓기</p>' +
      '<p class="admin-dropzone-hint">JPG, PNG, WEBP · 올리면 바로 반영됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-hero-path">또는 이미지 파일 경로 (assets/images/...)</label>' +
      '<input type="text" id="admin-hero-path" class="admin-input" data-path-target="hero" value="' +
      escapeHtml(isInternalRef(hero.image) ? '' : hero.image || '') +
      '" placeholder="assets/images/hero-dress.jpg" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="hero">메인 사진 삭제</button>' +
      '</div>' +
      '</div>' +
      '<div>' +
      '<p class="admin-field-label" style="margin-bottom:1rem;">HOME · 왼쪽 문구 및 버튼</p>' +
      '<div class="admin-field-row" style="margin-top:0;">' +
      '<label class="admin-field-label">상단 작은 영문 문구 · THE ART OF SEEING</label>' +
      '<input type="text" class="admin-input" data-hero-field="kicker" value="' +
      escapeHtml(hero.kicker || '') +
      '" />' +
      '</div>' +
      '<div class="admin-form-grid-2" style="margin-top:1.15rem;">' +
      '<div>' +
      '<label class="admin-field-label">메인 제목 첫 줄 · Beyond</label>' +
      '<input type="text" class="admin-input" data-hero-field="titleRegular" value="' +
      escapeHtml(hero.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">메인 제목 둘째 줄 (이탤릭) · the Frame.</label>' +
      '<input type="text" class="admin-input" data-hero-field="titleItalic" value="' +
      escapeHtml(hero.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">제목 아래 소개 문구 (이탤릭)</label>' +
      '<textarea class="admin-textarea" data-hero-field="description">' +
      escapeHtml(hero.description || '') +
      '</textarea>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">버튼 문구 · VIEW MY WORKS</label>' +
      '<input type="text" class="admin-input" data-hero-field="ctaLabel" value="' +
      escapeHtml(hero.ctaLabel || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderAdminFilmTab() {
    var film = config.film || {};
    var filmSrc = resolveMediaSrc(film.videoUrl);
    var filmEmbed = getVideoEmbedInfo(film.videoUrl);
    var posterSrc = resolveMediaSrc(film.posterUrl);

    return (
      '<section class="admin-panel" aria-label="FILM 영상 및 문구 수정">' +
      '<div class="admin-panel-head">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">FILM · 영상 화면</p>' +
      '<h2 class="admin-panel-title">Through <span class="serif-italic">My Lens.</span></h2>' +
      '<p class="admin-panel-sub">FILM 페이지의 16:9 포트폴리오 영상과 화면 문구를 수정합니다.</p>' +
      '</div>' +
      '<div class="admin-grid-2">' +
      '<div>' +
      '<p class="admin-field-label">FILM · 16:9 포트폴리오 영상</p>' +
      '<div class="admin-preview-box admin-preview-box--video" data-drop-target="film">' +
      (filmEmbed
        ? '<iframe class="film-embed-iframe" src="' +
          escapeHtml(filmEmbed.embedUrl) +
          '" title="Film preview" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>'
        : filmSrc
        ? '<video src="' +
          escapeHtml(filmSrc) +
          '" controls playsinline' +
          (posterSrc ? ' poster="' + escapeHtml(posterSrc) + '"' : '') +
          '></video>'
        : renderArchivalPlate('FILM 영상 파일 또는 링크 등록', '16:9 MP4 / YOUTUBE / VIMEO')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="film">' +
      '<input type="file" accept="video/mp4,video/webm,video/*" data-file-target="film" aria-label="FILM 영상 업로드" />' +
      '<p class="admin-dropzone-text">영상 파일 클릭 또는 끌어다 놓기 (로컬 미리보기)</p>' +
      '<p class="admin-dropzone-hint">모든 기기 반영·고화질 영상은 아래 YouTube / Vimeo 링크를 추천합니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-film-path">영상 링크 또는 파일 경로 (YouTube · Vimeo · MP4 URL · assets/videos/...)</label>' +
      '<input type="text" id="admin-film-path" class="admin-input" data-path-target="film" value="' +
      escapeHtml(isInternalRef(film.videoUrl) ? '' : film.videoUrl || '') +
      '" placeholder="https://youtu.be/... 또는 assets/videos/portfolio-film.mp4" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="film">영상 삭제</button>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<p class="admin-field-label">영상 썸네일 이미지 (재생 전 화면 · 선택 사항)</p>' +
      '<div class="admin-dropzone" data-drop-target="film-poster">' +
      '<input type="file" accept="image/*" data-file-target="film-poster" aria-label="영상 썸네일 업로드" />' +
      '<p class="admin-dropzone-text">' +
      (posterSrc ? '썸네일 등록됨 · 끌어다 놓으면 교체' : '썸네일 이미지 클릭 또는 끌어다 놓기') +
      '</p>' +
      '<p class="admin-dropzone-hint">재생 버튼 누르기 전에 보일 대표 이미지입니다</p>' +
      '</div>' +
      (posterSrc
        ? '<div class="admin-action-strip"><button type="button" class="admin-danger-link" data-clear-target="film-poster">썸네일 삭제</button></div>'
        : '') +
      '</div>' +
      '</div>' +
      '<div>' +
      '<p class="admin-field-label" style="margin-bottom:1rem;">FILM · 제목 및 하단 문구</p>' +
      '<div class="admin-field-row" style="margin-top:0;">' +
      '<label class="admin-field-label">상단 작은 영문 문구 · MOTION &amp; STORY</label>' +
      '<input type="text" class="admin-input" data-film-field="kicker" value="' +
      escapeHtml(film.kicker || '') +
      '" />' +
      '</div>' +
      '<div class="admin-form-grid-2" style="margin-top:1.15rem;">' +
      '<div>' +
      '<label class="admin-field-label">페이지 제목 첫 줄 · Through</label>' +
      '<input type="text" class="admin-input" data-film-field="titleRegular" value="' +
      escapeHtml(film.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">페이지 제목 둘째 줄 (이탤릭) · My Lens.</label>' +
      '<input type="text" class="admin-input" data-film-field="titleItalic" value="' +
      escapeHtml(film.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">영상 하단 영문 문구 · Every frame tells a story.</label>' +
      '<input type="text" class="admin-input" data-film-field="quote" value="' +
      escapeHtml(film.quote || '') +
      '" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">영상 하단 한글 문구 · 사진이 완성되기까지, 그 순간의 기록.</label>' +
      '<input type="text" class="admin-input" data-film-field="koreanSubtitle" value="' +
      escapeHtml(film.koreanSubtitle || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>'
    );
  }

  function renderAdminWorksTab() {
    var selected =
      projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      }) || projects[0];

    var sidebarItems = projects
      .map(function (p, idx) {
        var isSel = selected && p.id === selected.id;
        return (
          '<div class="admin-project-item' +
          (isSel ? ' is-selected' : '') +
          '" style="padding:0.75rem 0.65rem;">' +
          '<button type="button" style="text-align:left;width:100%;" data-select-project="' +
          escapeHtml(p.id) +
          '">' +
          '<span class="admin-project-item-meta">' +
          escapeHtml(p.number || '') +
          ' — ' +
          escapeHtml(p.category || '') +
          (idx < 2 ? ' · HOME 노출' : '') +
          '</span><br />' +
          '<span class="admin-project-item-title">' +
          escapeHtml(p.title || 'Untitled') +
          '</span>' +
          '</button>' +
          '<div class="admin-action-strip" style="margin-top:0.45rem;">' +
          '<button type="button" class="admin-danger-link" style="color:var(--text-muted);border-color:transparent;" data-move-project="' +
          idx +
          '" data-dir="-1"' +
          (idx === 0 ? ' disabled' : '') +
          '>↑ 위로</button>' +
          '<button type="button" class="admin-danger-link" style="color:var(--text-muted);border-color:transparent;" data-move-project="' +
          idx +
          '" data-dir="1"' +
          (idx === projects.length - 1 ? ' disabled' : '') +
          '>↓ 아래로</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    if (!selected) {
      return (
        '<div class="admin-panel">' +
        '<p class="admin-panel-sub">등록된 작품이 없습니다. 새 작품을 추가해 주세요.</p>' +
        '<button type="button" class="btn-outline" id="admin-add-project-btn">+ 새 작품 추가</button>' +
        '</div>'
      );
    }

    var coverSrc = resolveMediaSrc(selected.coverImage);
    var gallery = Array.isArray(selected.gallery) ? selected.gallery : [];
    var details = selected.details || {};
    var isSelectedBeyond = isBeyondProject(selected);

    var platesHtml = gallery.length
      ? gallery
          .map(function (plate, idx) {
            var plateImages = getPlateImages(plate);
            var thumbsHtml = plateImages.length
              ? '<div class="admin-plate-thumbs-grid">' +
                plateImages
                  .map(function (rawSrc, imgIdx) {
                    var resolved = resolveMediaSrc(rawSrc);
                    return (
                      '<div class="admin-plate-thumb-item">' +
                      '<div class="admin-plate-thumb">' +
                      (resolved
                        ? '<img src="' +
                          escapeHtml(resolved) +
                          '" alt="프레임 사진 ' +
                          (imgIdx + 1) +
                          '" />'
                        : renderArchivalPlate('사진 없음', '#' + (imgIdx + 1))) +
                      '</div>' +
                      '<div class="admin-plate-thumb-actions">' +
                      '<button type="button" class="admin-mini-btn" data-move-plate-img="' +
                      idx +
                      '" data-img-idx="' +
                      imgIdx +
                      '" data-dir="-1"' +
                      (imgIdx === 0 ? ' disabled' : '') +
                      ' aria-label="이전 순서">←</button>' +
                      '<label class="admin-mini-btn" style="cursor:pointer;" title="이 사진 교체">교체' +
                      '<input type="file" accept="image/*" data-replace-plate-img="' +
                      idx +
                      '" data-img-idx="' +
                      imgIdx +
                      '" style="display:none;" />' +
                      '</label>' +
                      '<button type="button" class="admin-mini-btn" data-move-plate-img="' +
                      idx +
                      '" data-img-idx="' +
                      imgIdx +
                      '" data-dir="1"' +
                      (imgIdx === plateImages.length - 1 ? ' disabled' : '') +
                      ' aria-label="다음 순서">→</button>' +
                      '<button type="button" class="admin-mini-btn admin-mini-btn--danger" data-remove-plate-img="' +
                      idx +
                      '" data-img-idx="' +
                      imgIdx +
                      '" aria-label="이 사진 삭제">×</button>' +
                      '</div>' +
                      '</div>'
                    );
                  })
                  .join('') +
                '</div>'
              : '<div class="admin-plate-thumb">' +
                renderArchivalPlate('사진 끌어다 놓기', 'FRAME ' + (idx + 1)) +
                '</div>';

            return (
              '<div class="admin-plate-card admin-plate-card--multi" data-plate-idx="' +
              idx +
              '" data-drop-plate="' +
              idx +
              '">' +
              '<div class="admin-plate-media-col">' +
              '<p class="admin-field-label" style="margin-bottom:0.5rem;">프레임 사진 (' +
              plateImages.length +
              '장)</p>' +
              thumbsHtml +
              '<div class="admin-dropzone admin-dropzone--compact" data-drop-plate="' +
              idx +
              '" style="margin-top:0.85rem;">' +
              '<input type="file" accept="image/*" multiple data-add-plate-images="' +
              idx +
              '" aria-label="이 프레임에 사진 여러 장 추가" />' +
              '<p class="admin-dropzone-text">+ 이 프레임에 사진 추가</p>' +
              '<p class="admin-dropzone-hint">여러 장 선택 또는 끌어다 놓기</p>' +
              '</div>' +
              '</div>' +
              '<div>' +
              (isSelectedBeyond
                ? '<div class="admin-field-row" style="margin-top:0;">' +
                  '<label class="admin-field-label">프레임 비율</label>' +
                  '<select class="admin-select" data-plate-field="orientation" data-plate-idx="' +
                  idx +
                  '">' +
                  buildRatioOptionsHtml(plate.orientation, false) +
                  '</select>' +
                  '</div>'
                : '<div class="admin-form-grid-2">' +
                  '<div>' +
                  '<label class="admin-field-label">상세 사진 제목 (Plate Title)</label>' +
                  '<input type="text" class="admin-input" data-plate-field="plateTitle" data-plate-idx="' +
                  idx +
                  '" value="' +
                  escapeHtml(plate.plateTitle || '') +
                  '" />' +
                  '</div>' +
                  '<div>' +
                  '<label class="admin-field-label">프레임 비율</label>' +
                  '<select class="admin-select" data-plate-field="orientation" data-plate-idx="' +
                  idx +
                  '">' +
                  buildRatioOptionsHtml(plate.orientation, false) +
                  '</select>' +
                  '</div>' +
                  '</div>') +
              '<div class="admin-field-row">' +
              '<label class="admin-field-label">프레임 표시 방식 (2장 이상일 때)</label>' +
              '<select class="admin-select" data-plate-field="frameMode" data-plate-idx="' +
              idx +
              '">' +
              '<option value="grid"' +
              (plate.frameMode !== 'slide' ? ' selected' : '') +
              '>나란히 보기 (한 프레임에 분할 배치)</option>' +
              '<option value="slide"' +
              (plate.frameMode === 'slide' ? ' selected' : '') +
              '>슬라이드 보기 (5초 자동 전환)</option>' +
              '</select>' +
              '</div>' +
              (isSelectedBeyond
                ? ''
                : '<div class="admin-field-row">' +
                  '<label class="admin-field-label">사진 아래 설명 (Caption)</label>' +
                  '<input type="text" class="admin-input" data-plate-field="caption" data-plate-idx="' +
                  idx +
                  '" value="' +
                  escapeHtml(plate.caption || '') +
                  '" />' +
                  '</div>') +
              '<div class="admin-field-row">' +
              '<label class="admin-field-label">파일 경로로 사진 추가 (assets/images/projects/...)</label>' +
              '<div class="admin-path-add-row">' +
              '<input type="text" class="admin-input" data-plate-path-input="' +
              idx +
              '" placeholder="assets/images/projects/photo.jpg" />' +
              '<button type="button" class="btn-outline admin-btn-sm" data-plate-path-add="' +
              idx +
              '">추가</button>' +
              '</div>' +
              '</div>' +
              '<div class="admin-action-strip">' +
              '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" data-move-plate="' +
              idx +
              '" data-dir="-1"' +
              (idx === 0 ? ' disabled' : '') +
              '>↑ 프레임 위로</button>' +
              '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" data-move-plate="' +
              idx +
              '" data-dir="1"' +
              (idx === gallery.length - 1 ? ' disabled' : '') +
              '>↓ 프레임 아래로</button>' +
              '<button type="button" class="admin-danger-link" data-remove-plate="' +
              idx +
              '">프레임 삭제</button>' +
              '</div>' +
              '</div>' +
              '</div>'
            );
          })
          .join('')
      : '<p class="admin-panel-sub" style="margin-top:1rem;">아직 상세 페이지 갤러리 프레임이 없습니다. 위 영역에 사진을 끌어다 놓아 새 프레임을 추가할 수 있습니다.</p>';

    var deleteProjectControl =
      state.confirmDeleteProjectId === selected.id
        ? '<span class="admin-inline-confirm">이 작품을 삭제할까요? ' +
          '<button type="button" class="admin-danger-link" id="admin-confirm-delete-project">삭제 확인</button>' +
          '<button type="button" class="admin-danger-link" style="color:var(--text-muted);" id="admin-cancel-delete-project">취소</button>' +
          '</span>'
        : '<button type="button" class="admin-danger-link" id="admin-request-delete-project">작품 삭제</button>';

    return (
      '<div class="admin-works-layout">' +
      '<aside class="admin-project-sidebar">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">WORKS 목록 (' +
      projects.length +
      ')</p>' +
      '<p class="admin-panel-sub" style="margin-bottom:0.75rem;font-size:0.8rem;">상위 2개 작품이 HOME에 함께 표시됩니다.</p>' +
      '<div class="admin-project-list">' +
      sidebarItems +
      '</div>' +
      '<button type="button" class="btn-outline admin-btn-sm" style="width:100%;" id="admin-add-project-btn">+ 새 작품 추가</button>' +
      '</aside>' +
      '<div class="admin-panel">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem;padding-bottom:1.25rem;border-bottom:1px solid var(--border-line);">' +
      '<div>' +
      '<p class="kicker" style="margin-bottom:0.25rem;">WORKS · 선택된 작품 ' +
      escapeHtml(selected.number || '') +
      '</p>' +
      '<h2 class="admin-panel-title" style="margin:0;">' +
      escapeHtml(selected.title || 'Untitled') +
      '</h2>' +
      '</div>' +
      '<div class="admin-action-strip" style="margin:0;">' +
      '<a href="#/works/' +
      encodeURIComponent(selected.id) +
      '" class="text-link-arrow">상세 페이지 보기 →</a>' +
      deleteProjectControl +
      '</div>' +
      '</div>' +
      '<div class="admin-grid-2" style="margin-bottom:2rem;">' +
      '<div>' +
      '<p class="admin-field-label">작품 대표 사진 (WORKS 목록 · 상세 상단)</p>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="project-cover">' +
      (coverSrc
        ? '<img src="' + escapeHtml(coverSrc) + '" alt="작품 대표 사진 미리보기" />'
        : renderArchivalPlate('작품 대표 사진', '대표 이미지')) +
      '</div>' +
      '</div>' +
      '<div>' +
      '<p class="admin-field-label">대표 사진 업로드</p>' +
      '<div class="admin-dropzone" data-drop-target="project-cover">' +
      '<input type="file" accept="image/*" data-file-target="project-cover" aria-label="작품 대표 사진 업로드" />' +
      '<p class="admin-dropzone-text">대표 사진 클릭 또는 끌어다 놓기</p>' +
      '<p class="admin-dropzone-hint">왼쪽 미리보기 박스나 이곳에 사진을 끌어다 놓으세요</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">또는 대표 사진 경로 (assets/images/projects/...)</label>' +
      '<input type="text" class="admin-input" id="admin-proj-cover-path" value="' +
      escapeHtml(isInternalRef(selected.coverImage) ? '' : selected.coverImage || '') +
      '" placeholder="assets/images/projects/cover.jpg" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">대표 사진 비율</label>' +
      '<select class="admin-select" data-proj-field="coverOrientation">' +
      buildRatioOptionsHtml(selected.coverOrientation, true) +
      '</select>' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" id="admin-clear-proj-cover">대표 사진 삭제</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      (isSelectedBeyond
        ? '<p class="admin-panel-sub" style="margin-bottom:0;">BEYOND는 사진 전용 섹션입니다. 사진 업로드·비율·표시 방식만 저장되며 설명, 제목, 노트는 입력·표시되지 않습니다.</p>'
        : '<div class="admin-form-grid-2">' +
          '<div>' +
          '<label class="admin-field-label">작품 번호 (예: 01)</label>' +
          '<input type="text" class="admin-input" data-proj-field="number" value="' +
          escapeHtml(selected.number || '') +
          '" />' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">필터 카테고리 (WORKS 탭 분류)</label>' +
          '<select class="admin-select" data-proj-field="category">' +
          ['PYGMALION', 'REFLECTION', 'IN BLOOM', 'STILL', 'BEYOND']
            .map(function (c) {
              return (
                '<option value="' +
                c +
                '"' +
                ((selected.category || '').toUpperCase() === c ? ' selected' : '') +
                '>' +
                c +
                '</option>'
              );
            })
            .join('') +
          '</select>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">표시 카테고리 문구 (예: PYGMALION)</label>' +
          '<input type="text" class="admin-input" data-proj-field="categoryLabel" value="' +
          escapeHtml(selected.categoryLabel || '') +
          '" />' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">작품 제목 (영문)</label>' +
          '<input type="text" class="admin-input" data-proj-field="title" value="' +
          escapeHtml(selected.title || '') +
          '" />' +
          '</div>' +
          '</div>' +
          '<div class="admin-field-row">' +
          '<label class="admin-field-label">작품 영문 부제 (이탤릭)</label>' +
          '<input type="text" class="admin-input" data-proj-field="subtitle" value="' +
          escapeHtml(selected.subtitle || '') +
          '" />' +
          '</div>' +
          '<div class="admin-field-row">' +
          '<label class="admin-field-label">작품 한글 설명</label>' +
          '<textarea class="admin-textarea" data-proj-field="description">' +
          escapeHtml(selected.description || '') +
          '</textarea>' +
          '</div>' +
          '<div style="margin-top:2.25rem;padding-top:1.75rem;border-top:1px solid var(--border-line);">' +
          '<h3 class="admin-panel-title" style="font-size:1.35rem;">상세 페이지 · Photography &amp; Craft Notes.</h3>' +
          '<div class="admin-form-grid-2" style="margin-top:1rem;">' +
          '<div>' +
          '<label class="admin-field-label">INTENT · 작품 제작 의도</label>' +
          '<textarea class="admin-textarea" data-detail-field="intent">' +
          escapeHtml(details.intent || '') +
          '</textarea>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">CONCEPT · 촬영 콘셉트</label>' +
          '<textarea class="admin-textarea" data-detail-field="concept">' +
          escapeHtml(details.concept || '') +
          '</textarea>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">LIGHTING · 조명 활용</label>' +
          '<textarea class="admin-textarea" data-detail-field="lighting">' +
          escapeHtml(details.lighting || '') +
          '</textarea>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">DIRECTION · 인물 및 포즈 연출</label>' +
          '<textarea class="admin-textarea" data-detail-field="direction">' +
          escapeHtml(details.direction || '') +
          '</textarea>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">COLOR &amp; RETOUCHING · 색보정 및 리터칭</label>' +
          '<textarea class="admin-textarea" data-detail-field="colorRetouching">' +
          escapeHtml(details.colorRetouching || '') +
          '</textarea>' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">EQUIPMENT · 촬영 장비</label>' +
          '<textarea class="admin-textarea" data-detail-field="equipment">' +
          escapeHtml(details.equipment || '') +
          '</textarea>' +
          '</div>' +
          '</div>' +
          '<div class="admin-field-row">' +
          '<label class="admin-field-label">ROLE · 직접 담당한 제작 역할</label>' +
          '<input type="text" class="admin-input" data-detail-field="role" value="' +
          escapeHtml(details.role || '') +
          '" />' +
          '</div>' +
          '</div>') +
      '<div style="margin-top:2.5rem;padding-top:2rem;border-top:1px solid var(--border-line);">' +
      '<h3 class="admin-panel-title" style="font-size:1.35rem;">상세 페이지 갤러리 사진 (' +
      gallery.length +
      ')</h3>' +
      '<p class="admin-panel-sub">여러 장의 사진을 한 번에 끌어다 놓거나 각 카드 위에 새 사진을 놓아 교체할 수 있습니다.</p>' +
      '<div class="admin-dropzone" data-drop-target="project-gallery">' +
      '<input type="file" accept="image/*" multiple data-file-target="project-gallery" aria-label="상세 페이지 갤러리 사진 여러 장 업로드" />' +
      '<p class="admin-dropzone-text">+ 상세 사진 여러 장 클릭 또는 끌어다 놓기</p>' +
      '<p class="admin-dropzone-hint">선택한 사진들이 상세 페이지 갤러리에 바로 추가됩니다</p>' +
      '</div>' +
      '<div class="admin-plate-list">' +
      platesHtml +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function renderAdminProfileTab() {
    var contact = config.contact || {};
    var about = config.about || {};
    var edu = about.education || {};
    var profileSrc = resolveMediaSrc(about.profileImage);
    var resumeSrc = resolveMediaSrc(contact.resumeUrl);
    var bioText = (about.bioParagraphs || []).join('\n');
    var skillsText = (about.skills || []).join('\n');
    var toolsText = (about.equipment || []).join('\n');
    var experiences = Array.isArray(about.experiences) ? about.experiences : [];

    var expCardsHtml = experiences
      .map(function (exp, idx) {
        return (
          '<div class="admin-exp-card">' +
          '<div class="admin-form-grid-2">' +
          '<div>' +
          '<label class="admin-field-label">EXPERIENCE · 제목</label>' +
          '<input type="text" class="admin-input" data-exp-field="title" data-exp-idx="' +
          idx +
          '" value="' +
          escapeHtml(exp.title || '') +
          '" />' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">EXPERIENCE · 부제 / 역할</label>' +
          '<input type="text" class="admin-input" data-exp-field="subtitle" data-exp-idx="' +
          idx +
          '" value="' +
          escapeHtml(exp.subtitle || '') +
          '" />' +
          '</div>' +
          '</div>' +
          '<div class="admin-field-row">' +
          '<label class="admin-field-label">EXPERIENCE · 설명</label>' +
          '<textarea class="admin-textarea" data-exp-field="description" data-exp-idx="' +
          idx +
          '">' +
          escapeHtml(exp.description || '') +
          '</textarea>' +
          '</div>' +
          '<div class="admin-action-strip">' +
          '<button type="button" class="admin-danger-link" data-remove-exp="' +
          idx +
          '">경력 항목 삭제</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="admin-grid-2">' +
      '<section class="admin-panel" aria-label="ABOUT 페이지 수정">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">ABOUT · 소개 화면</p>' +
      '<h2 class="admin-panel-title">The <span class="serif-italic">Photographer.</span></h2>' +
      '<p class="admin-panel-sub">ABOUT 페이지의 왼쪽 사진, 작가 정보, 학력, 역량, 경력을 수정합니다.</p>' +
      '<p class="admin-field-label">ABOUT · 왼쪽 작가 프로필 사진</p>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="profile">' +
      (profileSrc
        ? '<img src="' + escapeHtml(profileSrc) + '" alt="ABOUT 작가 프로필 사진 미리보기" />'
        : renderArchivalPlate('ABOUT 작가 프로필 사진', '3:4 세로 사진 권장')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="profile">' +
      '<input type="file" accept="image/*" data-file-target="profile" aria-label="작가 프로필 사진 업로드" />' +
      '<p class="admin-dropzone-text">작가 사진 클릭 또는 끌어다 놓기</p>' +
      '<p class="admin-dropzone-hint">JPG, PNG, WEBP · 올리면 바로 반영됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-profile-path">또는 이미지 파일 경로 (assets/images/...)</label>' +
      '<input type="text" id="admin-profile-path" class="admin-input" data-path-target="profile" value="' +
      escapeHtml(isInternalRef(about.profileImage) ? '' : about.profileImage || '') +
      '" placeholder="assets/images/profile.jpg" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="profile">작가 사진 삭제</button>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">이름 · Han Seungyeon</label>' +
      '<input type="text" class="admin-input" data-about-field="name" value="' +
      escapeHtml(about.name || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">역할 · Photographer &amp; Visual Creator</label>' +
      '<input type="text" class="admin-input" data-about-field="role" value="' +
      escapeHtml(about.role || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">EDUCATION · 학교</label>' +
      '<input type="text" class="admin-input" data-edu-field="school" value="' +
      escapeHtml(edu.school || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">EDUCATION · 전공</label>' +
      '<input type="text" class="admin-input" data-edu-field="major" value="' +
      escapeHtml(edu.major || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-about-bio">작가 소개 본문 (줄바꿈으로 문단 구분)</label>' +
      '<textarea id="admin-about-bio" class="admin-textarea" style="min-height:130px;">' +
      escapeHtml(bioText) +
      '</textarea>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-about-skills">PROFESSIONAL SKILLS (한 줄에 하나씩)</label>' +
      '<textarea id="admin-about-skills" class="admin-textarea" style="min-height:110px;">' +
      escapeHtml(skillsText) +
      '</textarea>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-about-tools">TOOLS &amp; WORKFLOW (한 줄에 하나씩)</label>' +
      '<textarea id="admin-about-tools" class="admin-textarea" style="min-height:95px;">' +
      escapeHtml(toolsText) +
      '</textarea>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">' +
      '<span class="admin-field-label" style="margin:0;">EXPERIENCE (경력)</span>' +
      '<button type="button" class="btn-outline admin-btn-sm" id="admin-add-exp-btn">+ 경력 추가</button>' +
      '</div>' +
      expCardsHtml +
      '</div>' +
      '</div>' +
      '</section>' +
      '<section class="admin-panel" aria-label="CONTACT 페이지 수정">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">CONTACT · 연락처 화면</p>' +
      '<h2 class="admin-panel-title">Let&#39;s Create <span class="serif-italic">Something Timeless.</span></h2>' +
      '<p class="admin-panel-sub">CONTACT 페이지 문구, 연락처, 이력서 PDF를 수정합니다.</p>' +
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">제목 첫 줄 · Let&#39;s Create</label>' +
      '<input type="text" class="admin-input" data-contact-field="titleRegular" value="' +
      escapeHtml(contact.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">제목 둘째 줄 (이탤릭) · Something Timeless.</label>' +
      '<input type="text" class="admin-input" data-contact-field="titleItalic" value="' +
      escapeHtml(contact.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">영문 부제 · New stories begin with a conversation.</label>' +
      '<input type="text" class="admin-input" data-contact-field="englishSubtitle" value="' +
      escapeHtml(contact.englishSubtitle || '') +
      '" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">한글 부제 · 새로운 아름다움을 함께 만들어가고 싶습니다.</label>' +
      '<input type="text" class="admin-input" data-contact-field="koreanSubtitle" value="' +
      escapeHtml(contact.koreanSubtitle || '') +
      '" />' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<div class="admin-field-row" style="margin-top:0;">' +
      '<label class="admin-field-label" for="admin-contact-email">EMAIL</label>' +
      '<input type="email" id="admin-contact-email" class="admin-input" data-contact-field="email" value="' +
      escapeHtml(contact.email || '') +
      '" placeholder="name@example.com" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-contact-ighandle">INSTAGRAM 계정 (@아이디)</label>' +
      '<input type="text" id="admin-contact-ighandle" class="admin-input" data-contact-field="instagramHandle" value="' +
      escapeHtml(contact.instagramHandle || '') +
      '" placeholder="@hanseungyeon" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-contact-igurl">INSTAGRAM 링크 (URL)</label>' +
      '<input type="url" id="admin-contact-igurl" class="admin-input" data-contact-field="instagramUrl" value="' +
      escapeHtml(contact.instagramUrl || '') +
      '" placeholder="https://instagram.com/..." />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-contact-phone">PHONE</label>' +
      '<input type="tel" id="admin-contact-phone" class="admin-input" data-contact-field="phone" value="' +
      escapeHtml(contact.phone || '') +
      '" placeholder="010-0000-0000" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<p class="admin-field-label">DOWNLOAD RESUME · 이력서 PDF</p>' +
      '<div class="admin-preview-box" style="aspect-ratio:16/7;" data-drop-target="resume">' +
      renderArchivalPlate(
        resumeSrc ? contact.resumeFileName || '이력서 PDF 등록됨' : '이력서 PDF 파일',
        resumeSrc ? '다운로드 활성화' : 'PDF 업로드 대기'
      ) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="resume">' +
      '<input type="file" accept="application/pdf" data-file-target="resume" aria-label="이력서 PDF 업로드" />' +
      '<p class="admin-dropzone-text">이력서 PDF 클릭 또는 끌어다 놓기</p>' +
      '<p class="admin-dropzone-hint">PDF 파일을 올리면 DOWNLOAD RESUME 버튼이 활성화됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-resume-path">또는 PDF 파일 경로 (assets/documents/...)</label>' +
      '<input type="text" id="admin-resume-path" class="admin-input" data-path-target="resume" value="' +
      escapeHtml(isInternalRef(contact.resumeUrl) ? '' : contact.resumeUrl || '') +
      '" placeholder="assets/documents/han-seungyeon-resume.pdf" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="resume">이력서 PDF 삭제</button>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '</div>'
    );
  }

  function renderAdminDashboardPage() {
    var resetControl = state.confirmReset
      ? '<span class="admin-inline-confirm">초기 상태로 되돌릴까요? ' +
        '<button type="button" class="admin-danger-link" id="admin-confirm-reset">초기화 확인</button>' +
        '<button type="button" class="admin-danger-link" style="color:var(--text-muted);" id="admin-cancel-reset">취소</button>' +
        '</span>'
      : '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" id="admin-request-reset">기본값 초기화</button>';

    var tabContent = '';
    if (state.adminTab === 'home') {
      tabContent = renderAdminHomeTab();
    } else if (state.adminTab === 'film') {
      tabContent = renderAdminFilmTab();
    } else if (state.adminTab === 'works') {
      tabContent = renderAdminWorksTab();
    } else {
      tabContent = renderAdminProfileTab();
    }

    var statusBanner = state.adminStatusMsg
      ? '<div class="admin-status-banner" role="status">' +
        '<span>' +
        escapeHtml(state.adminStatusMsg) +
        '</span>' +
        '<button type="button" class="admin-danger-link" style="color:var(--text-muted);border-color:transparent;" id="admin-dismiss-status">닫기</button>' +
        '</div>'
      : '';

    var cloudAuthControl = state.cloudUser
      ? '<span class="admin-cloud-badge">' +
        escapeHtml(state.cloudUser.email || 'Google Connected') +
        '</span>' +
        '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" id="admin-cloud-signout-btn">계정 해제</button>'
      : '<button type="button" class="btn-outline admin-btn-sm" id="admin-cloud-signin-btn">GOOGLE 관리자 연결</button>';

    return (
      '<section class="admin-page view-transition" aria-label="Portfolio Admin Dashboard">' +
      '<header class="admin-header">' +
      '<div>' +
      '<p class="kicker">ARCHIVE MANAGEMENT</p>' +
      '<h1 class="page-title" style="font-size:clamp(2.4rem,4.2vw,4rem);">Portfolio <span class="serif-italic">Admin.</span></h1>' +
      '</div>' +
      '<div class="admin-header-actions">' +
      cloudAuthControl +
      '<a href="#/home" class="btn-outline admin-btn-sm">사이트 보기 <span aria-hidden="true">→</span></a>' +
      resetControl +
      '</div>' +
      '</header>' +
      statusBanner +
      '<div class="admin-tabs" role="tablist">' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'home' ? ' is-active' : '') +
      '" data-admin-tab="home">HOME · 메인 사진</button>' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'film' ? ' is-active' : '') +
      '" data-admin-tab="film">FILM · 영상</button>' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'works' ? ' is-active' : '') +
      '" data-admin-tab="works">WORKS · 작품</button>' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'profile' ? ' is-active' : '') +
      '" data-admin-tab="profile">ABOUT · CONTACT</button>' +
      '</div>' +
      tabContent +
      '<div class="admin-bottom-actions">' +
      '<button type="button" class="btn-outline admin-bottom-btn" id="admin-save-now-btn"' +
      (state.cloudPublishing ? ' disabled' : '') +
      '>' +
      (state.cloudPublishing ? '전체 반영 중...' : '수정 완료') +
      '</button>' +
      '<button type="button" class="btn-outline btn-outline--muted admin-bottom-btn" id="admin-logout-btn">어드민 나가기</button>' +
      '</div>' +
      '</section>'
    );
  }

  /* ------------------------------------------------------------------------
     Admin Dashboard Event Handlers
  ------------------------------------------------------------------------ */

  function refreshAdminView(statusMessage) {
    if (statusMessage !== undefined) {
      state.adminStatusMsg = statusMessage;
    }
    mainEl.innerHTML = renderAdminDashboardPage();
    wireAdminDashboardEvents();
  }

  function processMediaUpload(target, files, plateIdx, imgIdx) {
    if (!files || !files.length) return;

    if (target === 'hero') {
      if (!files[0].type || files[0].type.indexOf('image/') === 0) {
        saveMediaBlob('hero_image', files[0]).then(function (ref) {
          config.hero.image = ref;
          saveOverrides();
          refreshAdminView('메인 대표 드레스 사진이 업로드되었습니다.');
        });
      }
      return;
    }

    if (target === 'profile') {
      if (!files[0].type || files[0].type.indexOf('image/') === 0) {
        saveMediaBlob('about_profile', files[0]).then(function (ref) {
          config.about.profileImage = ref;
          saveOverrides();
          refreshAdminView('작가 프로필 사진이 업로드되었습니다.');
        });
      }
      return;
    }

    if (target === 'film') {
      saveMediaBlob('film_video', files[0]).then(function (ref) {
        config.film.videoUrl = ref;
        saveOverrides();
        refreshAdminView('포트폴리오 영상이 업로드되어 16:9 플레이어에 반영되었습니다.');
      });
      return;
    }

    if (target === 'film-poster') {
      saveMediaBlob('film_poster', files[0]).then(function (ref) {
        config.film.posterUrl = ref;
        saveOverrides();
        refreshAdminView('영상 썸네일 이미지가 업로드되었습니다.');
      });
      return;
    }

    if (target === 'resume') {
      saveMediaBlob('contact_resume', files[0]).then(function (ref) {
        config.contact.resumeUrl = ref;
        config.contact.resumeFileName = files[0].name || 'HanSeungyeon_Resume.pdf';
        saveOverrides();
        refreshAdminView('이력서 PDF가 등록되었습니다.');
      });
      return;
    }

    if (target === 'project-cover') {
      var proj = projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      });
      if (!proj) return;
      saveMediaBlob('proj_' + proj.id + '_cover', files[0]).then(function (ref) {
        proj.coverImage = ref;
        saveOverrides();
        refreshAdminView(proj.title + ' 대표 사진이 업로드되었습니다.');
      });
      return;
    }

    if (target === 'project-gallery') {
      var selProj = projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      });
      if (!selProj) return;
      if (!Array.isArray(selProj.gallery)) selProj.gallery = [];
      var uploadPromises = Array.prototype.map.call(files, function (file, idx) {
        var key = 'proj_' + selProj.id + '_plate_' + Date.now() + '_' + idx;
        return saveMediaBlob(key, file).then(function (ref) {
          var plateNum = selProj.gallery.length + idx + 1;
          return {
            src: ref,
            images: [ref],
            frameMode: 'grid',
            alt: selProj.title + ' Plate ' + plateNum,
            orientation: 'portrait',
            plateTitle: 'Plate ' + plateNum + ' · ' + file.name.replace(/\.[^.]+$/, ''),
            caption: '',
          };
        });
      });
      Promise.all(uploadPromises).then(function (newPlates) {
        selProj.gallery = selProj.gallery.concat(newPlates);
        saveOverrides();
        refreshAdminView(newPlates.length + '개의 갤러리 프레임이 추가되었습니다.');
      });
      return;
    }

    if (target === 'plate-add-images' && plateIdx !== undefined) {
      var addProj = projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      });
      if (!addProj || !addProj.gallery || !addProj.gallery[plateIdx]) return;
      var targetPlate = addProj.gallery[plateIdx];
      var existing = getPlateImages(targetPlate);
      var addPromises = Array.prototype.map.call(files, function (file, idx) {
        var key = 'proj_' + addProj.id + '_plate_' + Date.now() + '_' + idx;
        return saveMediaBlob(key, file);
      });
      Promise.all(addPromises).then(function (refs) {
        setPlateImages(targetPlate, existing.concat(refs));
        saveOverrides();
        refreshAdminView(
          '프레임에 사진 ' + refs.length + '장이 추가되었습니다. (총 ' + targetPlate.images.length + '장)'
        );
      });
      return;
    }

    if (target === 'plate-replace-img' && plateIdx !== undefined && imgIdx !== undefined) {
      var targetProj = projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      });
      if (!targetProj || !targetProj.gallery || !targetProj.gallery[plateIdx]) return;
      var plateObj = targetProj.gallery[plateIdx];
      var currentImgs = getPlateImages(plateObj);
      if (imgIdx < 0 || imgIdx >= currentImgs.length) return;
      var plateKey = 'proj_' + targetProj.id + '_plate_' + Date.now();
      saveMediaBlob(plateKey, files[0]).then(function (ref) {
        var oldRef = currentImgs[imgIdx];
        currentImgs[imgIdx] = ref;
        setPlateImages(plateObj, currentImgs);
        var cleanup = isIdbRef(oldRef) ? deleteMediaBlob(oldRef.slice(6)) : Promise.resolve();
        cleanup.then(function () {
          saveOverrides();
          refreshAdminView('프레임 안의 사진이 교체되었습니다.');
        });
      });
    }
  }

  function bindDropTarget(el, target, plateIdx) {
    el.addEventListener('dragenter', function (e) {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('is-dragover');
    });
    el.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      el.classList.add('is-dragover');
    });
    el.addEventListener('dragleave', function (e) {
      if (!el.contains(e.relatedTarget)) {
        el.classList.remove('is-dragover');
      }
    });
    el.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('is-dragover');
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) {
        processMediaUpload(target, files, plateIdx);
      }
    });
  }

  function wireAdminGateEvents() {
    var form = document.getElementById('admin-page-gate-form');
    var input = document.getElementById('admin-page-passcode');
    var errorEl = document.getElementById('admin-page-error');
    if (!form || !input) return;

    input.focus();
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (input.value.trim() === ADMIN_PASSCODE) {
        setAdminAuthenticated(true);
        state.adminStatusMsg = '관리자 인증이 완료되었습니다. 사진·영상을 끌어다 놓거나 내용을 바로 수정할 수 있습니다.';
        renderCurrentRoute();
      } else {
        if (errorEl) {
          errorEl.textContent = '비밀번호가 올바르지 않습니다. 다시 확인해 주세요.';
        }
        input.value = '';
        input.focus();
      }
    });
  }

  function wireAdminDashboardEvents() {
    var dismissBtn = document.getElementById('admin-dismiss-status');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', function () {
        state.adminStatusMsg = '';
        refreshAdminView('');
      });
    }

    var cloudSignInBtn = document.getElementById('admin-cloud-signin-btn');
    if (cloudSignInBtn) {
      cloudSignInBtn.addEventListener('click', function () {
        if (!window.PortfolioCloud) {
          refreshAdminView('클라우드 동기화 모듈을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
          return;
        }
        window.PortfolioCloud.signIn()
          .then(function (user) {
            state.cloudUser = user;
            refreshAdminView(
              'Google 관리자 계정이 연결되었습니다 (' +
                (user ? user.email : '') +
                '). 이제 수정 완료 시 모든 사이트에 반영됩니다.'
            );
          })
          .catch(function (err) {
            var code = err && err.code ? String(err.code) : '';
            if (code.indexOf('unauthorized-domain') !== -1) {
              refreshAdminView(
                '현재 도메인이 Firebase 승인 도메인에 등록되어 있지 않습니다. Firebase 콘솔에서 Netlify 도메인을 추가해 주세요.'
              );
            } else {
              refreshAdminView('Google 관리자 로그인이 취소되었거나 실패했습니다. 다시 시도해 주세요.');
            }
          });
      });
    }

    var cloudSignOutBtn = document.getElementById('admin-cloud-signout-btn');
    if (cloudSignOutBtn) {
      cloudSignOutBtn.addEventListener('click', function () {
        if (!window.PortfolioCloud) return;
        window.PortfolioCloud.signOut().then(function () {
          state.cloudUser = null;
          refreshAdminView('Google 관리자 계정 연결이 해제되었습니다.');
        });
      });
    }

    var saveNowBtn = document.getElementById('admin-save-now-btn');
    if (saveNowBtn) {
      saveNowBtn.addEventListener('click', function () {
        if (state.cloudPublishing) return;
        saveOverrides();

        if (!window.PortfolioCloud) {
          refreshAdminView('로컬에 저장되었습니다. 클라우드 연결 후 모든 사이트에 반영됩니다.');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }

        function runPublish() {
          state.cloudPublishing = true;
          refreshAdminView('변경 사항과 사진을 모든 사이트에 반영하는 중입니다...');
          window.scrollTo({ top: 0, behavior: 'smooth' });

          window.PortfolioCloud.publishPortfolio(
            config,
            projects,
            getMediaBlob,
            function (progressMsg) {
              var bannerSpan = document.querySelector('.admin-status-banner span');
              if (bannerSpan) bannerSpan.textContent = progressMsg;
            }
          )
            .then(function (result) {
              state.cloudPublishing = false;
              if (result && result.config) {
                config = deepMerge(deepClone(defaultConfig), result.config);
                if (config && config.worksSection) {
                  config.worksSection.categories = [
                    'ALL',
                    'PYGMALION',
                    'REFLECTION',
                    'IN BLOOM',
                    'STILL',
                    'BEYOND',
                  ];
                }
              }
              if (result && Array.isArray(result.projects)) {
                projects = result.projects;
              }
              if (result && result.mediaMap) {
                Object.keys(result.mediaMap).forEach(function (k) {
                  state.cloudMediaCache[k] = result.mediaMap[k];
                });
              }
              saveOverrides();
              if (footerCopyEl && config.site && config.site.copyright) {
                footerCopyEl.textContent = config.site.copyright;
              }
              var msg = '수정이 완료되어 모든 사이트와 기기에 반영되었습니다.';
              if (result && result.warnings && result.warnings.length) {
                msg += ' (' + result.warnings.join(' ') + ')';
              }
              refreshAdminView(msg);
            })
            .catch(function (err) {
              state.cloudPublishing = false;
              var rawMsg = err && err.message ? String(err.message) : '';
              if (rawMsg.indexOf('Missing or insufficient permissions') !== -1 || rawMsg.indexOf('permission-denied') !== -1) {
                refreshAdminView(
                  '이 계정은 전체 사이트 수정 권한이 없습니다. 등록된 관리자 Google 계정으로 로그인해 주세요.'
                );
              } else {
                refreshAdminView(
                  '로컬에는 저장되었지만 클라우드 반영에 실패했습니다. 네트워크 또는 관리자 로그인을 확인해 주세요.'
                );
              }
            });
        }

        if (!window.PortfolioCloud.getCurrentUser()) {
          window.PortfolioCloud.signIn()
            .then(function (user) {
              state.cloudUser = user;
              runPublish();
            })
            .catch(function (err) {
              var code = err && err.code ? String(err.code) : '';
              if (code.indexOf('unauthorized-domain') !== -1) {
                refreshAdminView(
                  '로컬에 저장되었습니다. Netlify 도메인을 Firebase 승인 도메인에 추가하면 전체 사이트에 반영됩니다.'
                );
              } else {
                refreshAdminView(
                  '로컬에는 저장되었습니다. 모든 사이트에 반영하려면 Google 관리자 로그인을 완료해 주세요.'
                );
              }
              window.scrollTo({ top: 0, behavior: 'smooth' });
            });
          return;
        }

        runPublish();
      });
    }

    var logoutBtn = document.getElementById('admin-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        setAdminAuthenticated(false);
        window.location.hash = '#/home';
      });
    }

    var reqResetBtn = document.getElementById('admin-request-reset');
    if (reqResetBtn) {
      reqResetBtn.addEventListener('click', function () {
        state.confirmReset = true;
        refreshAdminView();
      });
    }

    var cancelResetBtn = document.getElementById('admin-cancel-reset');
    if (cancelResetBtn) {
      cancelResetBtn.addEventListener('click', function () {
        state.confirmReset = false;
        refreshAdminView();
      });
    }

    var confirmResetBtn = document.getElementById('admin-confirm-reset');
    if (confirmResetBtn) {
      confirmResetBtn.addEventListener('click', function () {
        var cloudReset =
          window.PortfolioCloud && window.PortfolioCloud.getCurrentUser()
            ? window.PortfolioCloud.resetPublishedPortfolio().catch(function () {
                return null;
              })
            : Promise.resolve();

        Promise.all([clearAllMediaBlobs(), cloudReset]).then(function () {
          try {
            window.localStorage.removeItem(STORAGE_KEY);
          } catch (_e) {
            // ignore
          }
          state.cloudMediaCache = {};
          config = deepClone(defaultConfig);
          projects = deepClone(defaultProjects);
          state.adminSelectedProjectId = projects.length ? projects[0].id : '';
          state.confirmReset = false;
          refreshAdminView('모든 변경 사항을 초기 기본값으로 되돌렸습니다.');
        });
      });
    }

    // Tab switching
    document.querySelectorAll('[data-admin-tab]').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        state.adminTab = tabBtn.getAttribute('data-admin-tab') || 'home';
        state.confirmDeleteProjectId = '';
        refreshAdminView();
      });
    });

    // Bind full Drag & Drop on every preview box and dropzone
    document.querySelectorAll('[data-drop-target]').forEach(function (el) {
      var target = el.getAttribute('data-drop-target');
      bindDropTarget(el, target);
    });

    document.querySelectorAll('[data-drop-plate]').forEach(function (el) {
      var idx = parseInt(el.getAttribute('data-drop-plate') || '0', 10);
      bindDropTarget(el, 'plate-add-images', idx);
    });

    // File input selections
    document.querySelectorAll('[data-file-target]').forEach(function (input) {
      input.addEventListener('change', function () {
        var target = input.getAttribute('data-file-target');
        processMediaUpload(target, input.files);
      });
    });

    // Media tab path inputs
    document.querySelectorAll('[data-path-target]').forEach(function (input) {
      input.addEventListener('change', function () {
        var target = input.getAttribute('data-path-target');
        var val = input.value.trim();
        if (target === 'hero') config.hero.image = val;
        if (target === 'profile') config.about.profileImage = val;
        if (target === 'film') config.film.videoUrl = val;
        if (target === 'resume') config.contact.resumeUrl = val;
        saveOverrides();
        refreshAdminView('경로 설정이 저장되었습니다.');
      });
    });

    // Media tab remove buttons
    document.querySelectorAll('[data-clear-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-clear-target');
        var keyMap = {
          hero: 'hero_image',
          profile: 'about_profile',
          film: 'film_video',
          'film-poster': 'film_poster',
          resume: 'contact_resume',
        };
        deleteMediaBlob(keyMap[target]).then(function () {
          if (target === 'hero') config.hero.image = '';
          if (target === 'profile') config.about.profileImage = '';
          if (target === 'film') config.film.videoUrl = '';
          if (target === 'film-poster') config.film.posterUrl = '';
          if (target === 'resume') config.contact.resumeUrl = '';
          saveOverrides();
          refreshAdminView('등록된 파일이 제거되었습니다.');
        });
      });
    });

    // Hero & Film text direct editing (live save on input)
    document.querySelectorAll('[data-hero-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var field = el.getAttribute('data-hero-field');
        if (!config.hero) config.hero = {};
        config.hero[field] = el.value;
        saveOverrides();
      });
    });

    document.querySelectorAll('[data-film-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var field = el.getAttribute('data-film-field');
        if (!config.film) config.film = {};
        config.film[field] = el.value;
        saveOverrides();
      });
    });

    // Works tab: select & reorder projects
    document.querySelectorAll('[data-select-project]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.adminSelectedProjectId = btn.getAttribute('data-select-project');
        state.confirmDeleteProjectId = '';
        refreshAdminView();
      });
    });

    document.querySelectorAll('[data-move-project]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-move-project') || '0', 10);
        var dir = parseInt(btn.getAttribute('data-dir') || '0', 10);
        var nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= projects.length) return;
        var temp = projects[idx];
        projects[idx] = projects[nextIdx];
        projects[nextIdx] = temp;
        saveOverrides();
        refreshAdminView('작품 표시 순서가 변경되었습니다.');
      });
    });

    // Works tab: add project
    var addProjBtn = document.getElementById('admin-add-project-btn');
    if (addProjBtn) {
      addProjBtn.addEventListener('click', function () {
        var nextNum = String(projects.length + 1).padStart(2, '0');
        var newId = 'collection-' + Date.now();
        var newProject = {
          id: newId,
          number: nextNum,
          category: 'PYGMALION',
          categoryLabel: 'PYGMALION',
          title: 'New Collection.',
          subtitle: 'A quiet study in light and grace.',
          description: '작품 설명을 입력해 주세요.',
          coverImage: '',
          coverAlt: 'New collection cover',
          coverOrientation: 'portrait',
          details: {
            intent: '',
            concept: '',
            lighting: '',
            direction: '',
            colorRetouching: '',
            equipment: '',
            role: '',
          },
          gallery: [],
        };
        projects.push(newProject);
        state.adminSelectedProjectId = newId;
        saveOverrides();
        refreshAdminView('새 작품 컬렉션이 추가되었습니다.');
      });
    }

    // Works tab: delete project inline confirmation
    var reqDelProj = document.getElementById('admin-request-delete-project');
    if (reqDelProj) {
      reqDelProj.addEventListener('click', function () {
        state.confirmDeleteProjectId = state.adminSelectedProjectId;
        refreshAdminView();
      });
    }
    var cancelDelProj = document.getElementById('admin-cancel-delete-project');
    if (cancelDelProj) {
      cancelDelProj.addEventListener('click', function () {
        state.confirmDeleteProjectId = '';
        refreshAdminView();
      });
    }
    var confirmDelProj = document.getElementById('admin-confirm-delete-project');
    if (confirmDelProj) {
      confirmDelProj.addEventListener('click', function () {
        projects = projects.filter(function (p) {
          return p.id !== state.adminSelectedProjectId;
        });
        state.confirmDeleteProjectId = '';
        state.adminSelectedProjectId = projects.length ? projects[0].id : '';
        saveOverrides();
        refreshAdminView('작품이 삭제되었습니다.');
      });
    }

    // Selected project field updates
    var selectedProj = projects.find(function (p) {
      return p.id === state.adminSelectedProjectId;
    });

    if (selectedProj) {
      var coverPathInput = document.getElementById('admin-proj-cover-path');
      if (coverPathInput) {
        coverPathInput.addEventListener('change', function () {
          selectedProj.coverImage = coverPathInput.value.trim();
          saveOverrides();
          refreshAdminView('대표 이미지 경로가 저장되었습니다.');
        });
      }

      var clearProjCoverBtn = document.getElementById('admin-clear-proj-cover');
      if (clearProjCoverBtn) {
        clearProjCoverBtn.addEventListener('click', function () {
          deleteMediaBlob('proj_' + selectedProj.id + '_cover').then(function () {
            selectedProj.coverImage = '';
            saveOverrides();
            refreshAdminView('작품 대표 사진이 제거되었습니다.');
          });
        });
      }

      document.querySelectorAll('[data-proj-field]').forEach(function (el) {
        var evtName = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(evtName, function () {
          var field = el.getAttribute('data-proj-field');
          selectedProj[field] = el.value;
          saveOverrides();
        });
        if (el.tagName !== 'SELECT') {
          el.addEventListener('change', function () {
            var field = el.getAttribute('data-proj-field');
            if (field === 'title' || field === 'number' || field === 'category') {
              refreshAdminView('작품 정보가 저장되었습니다.');
            }
          });
        }
      });

      document.querySelectorAll('[data-detail-field]').forEach(function (el) {
        el.addEventListener('input', function () {
          var field = el.getAttribute('data-detail-field');
          if (!selectedProj.details) selectedProj.details = {};
          selectedProj.details[field] = el.value;
          saveOverrides();
        });
      });

      // Gallery plate editing
      document.querySelectorAll('[data-plate-field]').forEach(function (el) {
        var evtName = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(evtName, function () {
          var idx = parseInt(el.getAttribute('data-plate-idx') || '0', 10);
          var field = el.getAttribute('data-plate-field');
          if (selectedProj.gallery && selectedProj.gallery[idx]) {
            selectedProj.gallery[idx][field] = el.value;
            saveOverrides();
          }
        });
      });

      document.querySelectorAll('[data-add-plate-images]').forEach(function (input) {
        input.addEventListener('change', function () {
          var idx = parseInt(input.getAttribute('data-add-plate-images') || '0', 10);
          processMediaUpload('plate-add-images', input.files, idx);
        });
      });

      document.querySelectorAll('[data-replace-plate-img]').forEach(function (input) {
        input.addEventListener('change', function () {
          var idx = parseInt(input.getAttribute('data-replace-plate-img') || '0', 10);
          var imgIdx = parseInt(input.getAttribute('data-img-idx') || '0', 10);
          processMediaUpload('plate-replace-img', input.files, idx, imgIdx);
        });
      });

      document.querySelectorAll('[data-move-plate-img]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-move-plate-img') || '0', 10);
          var imgIdx = parseInt(btn.getAttribute('data-img-idx') || '0', 10);
          var dir = parseInt(btn.getAttribute('data-dir') || '0', 10);
          if (!selectedProj.gallery || !selectedProj.gallery[idx]) return;
          var imgs = getPlateImages(selectedProj.gallery[idx]);
          var nextIdx = imgIdx + dir;
          if (nextIdx < 0 || nextIdx >= imgs.length) return;
          var tmp = imgs[imgIdx];
          imgs[imgIdx] = imgs[nextIdx];
          imgs[nextIdx] = tmp;
          setPlateImages(selectedProj.gallery[idx], imgs);
          saveOverrides();
          refreshAdminView('프레임 내 사진 순서가 변경되었습니다.');
        });
      });

      document.querySelectorAll('[data-remove-plate-img]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-remove-plate-img') || '0', 10);
          var imgIdx = parseInt(btn.getAttribute('data-img-idx') || '0', 10);
          if (!selectedProj.gallery || !selectedProj.gallery[idx]) return;
          var imgs = getPlateImages(selectedProj.gallery[idx]);
          if (imgIdx < 0 || imgIdx >= imgs.length) return;
          var removedRef = imgs.splice(imgIdx, 1)[0];
          setPlateImages(selectedProj.gallery[idx], imgs);
          var cleanup = isIdbRef(removedRef)
            ? deleteMediaBlob(removedRef.slice(6))
            : Promise.resolve();
          cleanup.then(function () {
            saveOverrides();
            refreshAdminView('프레임에서 사진이 삭제되었습니다.');
          });
        });
      });

      document.querySelectorAll('[data-plate-path-add]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-plate-path-add') || '0', 10);
          var input = document.querySelector('[data-plate-path-input="' + idx + '"]');
          if (!input || !selectedProj.gallery || !selectedProj.gallery[idx]) return;
          var val = input.value.trim();
          if (!val) return;
          var imgs = getPlateImages(selectedProj.gallery[idx]);
          imgs.push(val);
          setPlateImages(selectedProj.gallery[idx], imgs);
          saveOverrides();
          refreshAdminView('프레임에 이미지 경로가 추가되었습니다.');
        });
      });

      document.querySelectorAll('[data-move-plate]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-move-plate') || '0', 10);
          var dir = parseInt(btn.getAttribute('data-dir') || '0', 10);
          var nextIdx = idx + dir;
          if (
            !selectedProj.gallery ||
            nextIdx < 0 ||
            nextIdx >= selectedProj.gallery.length
          ) {
            return;
          }
          var temp = selectedProj.gallery[idx];
          selectedProj.gallery[idx] = selectedProj.gallery[nextIdx];
          selectedProj.gallery[nextIdx] = temp;
          saveOverrides();
          refreshAdminView('프레임 순서가 변경되었습니다.');
        });
      });

      document.querySelectorAll('[data-remove-plate]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-remove-plate') || '0', 10);
          if (!selectedProj.gallery || !selectedProj.gallery[idx]) return;
          var removed = selectedProj.gallery.splice(idx, 1)[0];
          var refs = getPlateImages(removed);
          var cleanups = refs
            .filter(isIdbRef)
            .map(function (ref) {
              return deleteMediaBlob(ref.slice(6));
            });
          Promise.all(cleanups).then(function () {
            saveOverrides();
            refreshAdminView('갤러리 프레임이 삭제되었습니다.');
          });
        });
      });
    }

    // Contact & Profile tab (live input save)
    document.querySelectorAll('[data-contact-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var field = el.getAttribute('data-contact-field');
        if (!config.contact) config.contact = {};
        config.contact[field] = el.value;
        saveOverrides();
      });
    });

    document.querySelectorAll('[data-about-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var field = el.getAttribute('data-about-field');
        if (!config.about) config.about = {};
        config.about[field] = el.value;
        saveOverrides();
      });
    });

    document.querySelectorAll('[data-edu-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var field = el.getAttribute('data-edu-field');
        if (!config.about) config.about = {};
        if (!config.about.education) config.about.education = {};
        config.about.education[field] = el.value;
        saveOverrides();
      });
    });

    var bioInput = document.getElementById('admin-about-bio');
    if (bioInput) {
      bioInput.addEventListener('input', function () {
        config.about.bioParagraphs = bioInput.value
          .split('\n')
          .map(function (line) {
            return line.trim();
          })
          .filter(Boolean);
        saveOverrides();
      });
    }

    var skillsInput = document.getElementById('admin-about-skills');
    if (skillsInput) {
      skillsInput.addEventListener('input', function () {
        config.about.skills = skillsInput.value
          .split('\n')
          .map(function (line) {
            return line.trim();
          })
          .filter(Boolean);
        saveOverrides();
      });
    }

    var toolsInput = document.getElementById('admin-about-tools');
    if (toolsInput) {
      toolsInput.addEventListener('input', function () {
        config.about.equipment = toolsInput.value
          .split('\n')
          .map(function (line) {
            return line.trim();
          })
          .filter(Boolean);
        saveOverrides();
      });
    }

    // Experiences add / edit / remove
    var addExpBtn = document.getElementById('admin-add-exp-btn');
    if (addExpBtn) {
      addExpBtn.addEventListener('click', function () {
        if (!config.about) config.about = {};
        if (!Array.isArray(config.about.experiences)) config.about.experiences = [];
        config.about.experiences.push({
          title: 'New Experience',
          subtitle: 'Photography · Lighting',
          description: '경험 내용을 입력해 주세요.',
        });
        saveOverrides();
        refreshAdminView('새 경력 항목이 추가되었습니다.');
      });
    }

    document.querySelectorAll('[data-exp-field]').forEach(function (el) {
      el.addEventListener('input', function () {
        var idx = parseInt(el.getAttribute('data-exp-idx') || '0', 10);
        var field = el.getAttribute('data-exp-field');
        if (config.about && config.about.experiences && config.about.experiences[idx]) {
          config.about.experiences[idx][field] = el.value;
          saveOverrides();
        }
      });
    });

    document.querySelectorAll('[data-remove-exp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-remove-exp') || '0', 10);
        if (!config.about || !Array.isArray(config.about.experiences)) return;
        config.about.experiences.splice(idx, 1);
        saveOverrides();
        refreshAdminView('경력 항목이 삭제되었습니다.');
      });
    });
  }

  /* ------------------------------------------------------------------------
     Admin Passcode Modal Controls
  ------------------------------------------------------------------------ */

  function openAdminModal() {
    if (isAdminAuthenticated()) {
      window.location.hash = '#/admin';
      return;
    }
    state.lastFocusedBeforeModal = document.activeElement;
    if (adminModalErrorEl) adminModalErrorEl.textContent = '';
    if (adminModalPassInput) adminModalPassInput.value = '';
    adminModalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      adminModalEl.classList.add('is-open');
    });
    if (adminModalPassInput) adminModalPassInput.focus();
  }

  function closeAdminModal() {
    if (!adminModalEl || adminModalEl.hidden) return;
    adminModalEl.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () {
      adminModalEl.hidden = true;
      if (state.lastFocusedBeforeModal && state.lastFocusedBeforeModal.focus) {
        state.lastFocusedBeforeModal.focus();
      }
    }, 220);
  }

  function initAdminModalEvents() {
    if (openAdminModalBtn) {
      openAdminModalBtn.addEventListener('click', openAdminModal);
    }
    if (mobileAdminBtn) {
      mobileAdminBtn.addEventListener('click', function () {
        closeMobileMenu();
        openAdminModal();
      });
    }
    if (adminModalCloseBtn) {
      adminModalCloseBtn.addEventListener('click', closeAdminModal);
    }
    if (adminModalCancelBtn) {
      adminModalCancelBtn.addEventListener('click', closeAdminModal);
    }
    if (adminModalEl) {
      adminModalEl.addEventListener('click', function (e) {
        if (e.target === adminModalEl) {
          closeAdminModal();
        }
      });
    }
    if (adminModalForm) {
      adminModalForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var entered = adminModalPassInput ? adminModalPassInput.value.trim() : '';
        if (entered === ADMIN_PASSCODE) {
          setAdminAuthenticated(true);
          closeAdminModal();
          state.adminStatusMsg =
            '관리자 인증이 완료되었습니다. 업로드한 사진과 설정은 즉시 포트폴리오에 반영됩니다.';
          if (window.location.hash === '#/admin') {
            renderCurrentRoute();
          } else {
            window.location.hash = '#/admin';
          }
        } else {
          if (adminModalErrorEl) {
            adminModalErrorEl.textContent = '비밀번호가 올바르지 않습니다. 다시 확인해 주세요.';
          }
          if (adminModalPassInput) {
            adminModalPassInput.value = '';
            adminModalPassInput.focus();
          }
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Page Rendering & Event Wiring
  ------------------------------------------------------------------------ */

  function setupRevealAnimations() {
    if (state.revealObserver) {
      state.revealObserver.disconnect();
    }

    var targets = document.querySelectorAll('.reveal-fade, .reveal-from-left, .reveal-from-right');
    if (!targets.length) return;

    var reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || !('IntersectionObserver' in window)) {
      targets.forEach(function (el) {
        el.classList.add('is-visible');
      });
      return;
    }

    state.revealObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
    );

    targets.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 1.15) {
        el.classList.add('is-visible');
      } else {
        state.revealObserver.observe(el);
      }
    });
  }

  function clearWorkSlideshows() {
    if (state.workSlideTimers && state.workSlideTimers.length) {
      state.workSlideTimers.forEach(function (timerId) {
        clearInterval(timerId);
      });
    }
    state.workSlideTimers = [];
  }

  function setupWorkSlideshows() {
    clearWorkSlideshows();
    var shows = document.querySelectorAll('[data-work-slideshow]');
    if (!shows.length) return;

    shows.forEach(function (container) {
      var slides = container.querySelectorAll('.work-slide-img');
      if (slides.length < 2) return;
      var dots = container.querySelectorAll('.work-slide-dot');
      var currentIdx = 0;

      var timerId = window.setInterval(function () {
        if (!document.body.contains(container)) {
          clearInterval(timerId);
          return;
        }
        slides[currentIdx].classList.remove('is-active');
        if (dots[currentIdx]) dots[currentIdx].classList.remove('is-active');
        currentIdx = (currentIdx + 1) % slides.length;
        slides[currentIdx].classList.add('is-active');
        if (dots[currentIdx]) dots[currentIdx].classList.add('is-active');
      }, 5000);

      state.workSlideTimers.push(timerId);
    });
  }

  function wireWorksFilter() {
    var filterButtons = document.querySelectorAll('.filter-btn');
    var worksListEl = document.getElementById('works-list');
    if (!filterButtons.length || !worksListEl) return;

    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nextCategory = btn.getAttribute('data-category') || 'ALL';
        state.activeCategory = nextCategory;

        filterButtons.forEach(function (other) {
          var isMatch = other.getAttribute('data-category') === nextCategory;
          other.classList.toggle('is-active', isMatch);
          other.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
        });

        worksListEl.innerHTML = renderWorksListMarkup(getFilteredProjects(nextCategory), {
          homePreview: false,
        });
        wireProjectLightboxTriggers();
        setupWorkSlideshows();
        setupRevealAnimations();
      });
    });
  }

  function wireHeroScroll() {
    var heroBtn = document.getElementById('hero-view-works-btn');
    if (!heroBtn) return;
    heroBtn.addEventListener('click', function () {
      var target = document.getElementById('home-works');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.location.hash = '#/works';
      }
    });
  }

  function wireFilmControls() {
    var video = document.getElementById('portfolio-film-video');
    if (!video) return;

    var playBtn = document.getElementById('film-play-btn');
    var seekRange = document.getElementById('film-seek-range');
    var timeDisplay = document.getElementById('film-time-display');
    var muteBtn = document.getElementById('film-mute-btn');
    var volumeRange = document.getElementById('film-volume-range');
    var fullscreenBtn = document.getElementById('film-fullscreen-btn');

    function syncPlayButton() {
      if (!playBtn) return;
      playBtn.textContent = video.paused ? 'PLAY' : 'PAUSE';
      playBtn.setAttribute('aria-label', video.paused ? 'Play video' : 'Pause video');
    }

    function syncTime() {
      if (!timeDisplay || !seekRange) return;
      var duration = video.duration || 0;
      var current = video.currentTime || 0;
      timeDisplay.textContent = formatTime(current) + ' / ' + formatTime(duration);
      if (duration > 0) {
        seekRange.value = String((current / duration) * 100);
      }
    }

    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (video.paused) {
          video.play();
        } else {
          video.pause();
        }
      });
    }

    video.addEventListener('click', function () {
      if (video.paused) {
        video.play();
      } else {
        video.pause();
      }
    });

    video.addEventListener('play', syncPlayButton);
    video.addEventListener('pause', syncPlayButton);
    video.addEventListener('loadedmetadata', syncTime);
    video.addEventListener('timeupdate', syncTime);

    if (seekRange) {
      seekRange.addEventListener('input', function () {
        if (!video.duration) return;
        var pct = parseFloat(seekRange.value) || 0;
        video.currentTime = (pct / 100) * video.duration;
      });
    }

    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        video.muted = !video.muted;
        muteBtn.textContent = video.muted ? 'MUTED' : 'SOUND';
      });
    }

    if (volumeRange) {
      volumeRange.addEventListener('input', function () {
        var vol = parseFloat(volumeRange.value);
        video.volume = vol;
        video.muted = vol === 0;
        if (muteBtn) {
          muteBtn.textContent = video.muted ? 'MUTED' : 'SOUND';
        }
      });
    }

    if (fullscreenBtn) {
      fullscreenBtn.addEventListener('click', function () {
        var container = video.closest('.film-player-shell') || video;
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else if (container.requestFullscreen) {
          container.requestFullscreen();
        }
      });
    }
  }

  function wireResumePendingNotice() {
    var pendingBtn = document.getElementById('resume-pending-btn');
    var noteEl = document.getElementById('resume-note');
    if (!pendingBtn || !noteEl) return;

    pendingBtn.addEventListener('click', function () {
      noteEl.textContent = '관리자 페이지 또는 data.js에 이력서 PDF를 등록하면 다운로드할 수 있습니다.';
    });
  }

  function wireProjectLightboxTriggers() {
    var triggers = document.querySelectorAll('[data-lightbox-index]');
    if (!triggers.length) return;

    triggers.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var index = parseInt(btn.getAttribute('data-lightbox-index') || '0', 10);
        openLightbox(isNaN(index) ? 0 : index);
      });
    });
  }

  function renderCurrentRoute(options) {
    var preserveScroll = Boolean(options && options.preserveScroll);
    var prevScrollY = preserveScroll ? window.scrollY || window.pageYOffset || 0 : 0;
    clearWorkSlideshows();
    var route = parseRoute();
    updateActiveNav(route.name);

    var html = '';
    if (route.name === 'home') {
      html =
        '<div class="view-transition">' +
        renderHeroSection() +
        renderWorksSection({ id: 'home-works', standalone: false, homePreview: true }) +
        renderFilmSection({ videoOnly: true }) +
        '</div>';
    } else if (route.name === 'works') {
      html =
        '<div class="view-transition">' +
        renderWorksSection({ id: 'works-gallery', standalone: true }) +
        '</div>';
    } else if (route.name === 'about') {
      html = '<div class="view-transition">' + renderAboutSection() + '</div>';
    } else if (route.name === 'film') {
      html = '<div class="view-transition">' + renderFilmSection() + '</div>';
    } else if (route.name === 'contact') {
      html = '<div class="view-transition">' + renderContactSection() + '</div>';
    } else if (route.name === 'project') {
      html = renderProjectDetailPage(route.id);
    } else if (route.name === 'admin') {
      html = isAdminAuthenticated() ? renderAdminDashboardPage() : renderAdminGatePage();
    }

    mainEl.innerHTML = html;
    if (preserveScroll) {
      window.scrollTo({ top: prevScrollY, behavior: 'auto' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    if (route.name === 'admin') {
      if (isAdminAuthenticated()) {
        wireAdminDashboardEvents();
      } else {
        wireAdminGateEvents();
      }
    } else {
      wireHeroScroll();
      wireWorksFilter();
      wireFilmControls();
      wireResumePendingNotice();
      wireProjectLightboxTriggers();
      setupWorkSlideshows();
      setupRevealAnimations();
    }
  }

  /* ------------------------------------------------------------------------
     Lightbox Viewer
  ------------------------------------------------------------------------ */

  function renderLightboxSlide() {
    var slides = state.lightboxSlides;
    if (!slides.length) return;

    var slide = slides[state.lightboxIndex];
    var totalStr = String(slides.length).padStart(2, '0');
    var curStr = String(state.lightboxIndex + 1).padStart(2, '0');
    lightboxCounterEl.textContent = curStr + ' / ' + totalStr;

    if (slide.src) {
      lightboxMediaWrap.innerHTML =
        '<img src="' +
        escapeHtml(slide.src) +
        '" alt="' +
        escapeHtml(slide.alt || slide.title || 'Project image') +
        '" />';
    } else {
      lightboxMediaWrap.innerHTML = renderArchivalPlate(
        slide.title || 'Archival Plate',
        'PLATE ' + curStr + ' OF ' + totalStr
      );
    }

    lightboxCaptionEl.textContent = slide.caption || slide.title || '';
  }

  function openLightbox(index) {
    if (!state.lightboxSlides.length) return;
    state.lastFocusedBeforeLightbox = document.activeElement;
    state.lightboxIndex = Math.max(0, Math.min(index, state.lightboxSlides.length - 1));
    renderLightboxSlide();

    lightboxEl.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      lightboxEl.classList.add('is-open');
    });
    lightboxCloseBtn.focus();
  }

  function closeLightbox() {
    if (lightboxEl.hidden) return;
    lightboxEl.classList.remove('is-open');
    document.body.style.overflow = '';
    setTimeout(function () {
      lightboxEl.hidden = true;
      if (state.lastFocusedBeforeLightbox && state.lastFocusedBeforeLightbox.focus) {
        state.lastFocusedBeforeLightbox.focus();
      }
    }, 240);
  }

  function stepLightbox(delta) {
    if (!state.lightboxSlides.length) return;
    var len = state.lightboxSlides.length;
    state.lightboxIndex = (state.lightboxIndex + delta + len) % len;
    renderLightboxSlide();
  }

  function initLightboxEvents() {
    lightboxCloseBtn.addEventListener('click', closeLightbox);
    lightboxPrevBtn.addEventListener('click', function () {
      stepLightbox(-1);
    });
    lightboxNextBtn.addEventListener('click', function () {
      stepLightbox(1);
    });
    lightboxMobilePrevBtn.addEventListener('click', function () {
      stepLightbox(-1);
    });
    lightboxMobileNextBtn.addEventListener('click', function () {
      stepLightbox(1);
    });

    lightboxEl.addEventListener('click', function (e) {
      if (e.target === lightboxEl || e.target === lightboxStageEl) {
        closeLightbox();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!lightboxEl.hidden) {
        if (e.key === 'Escape') {
          closeLightbox();
        } else if (e.key === 'ArrowLeft') {
          stepLightbox(-1);
        } else if (e.key === 'ArrowRight') {
          stepLightbox(1);
        }
      } else if (adminModalEl && !adminModalEl.hidden && e.key === 'Escape') {
        closeAdminModal();
      } else if (!mobileDrawer.hidden && e.key === 'Escape') {
        closeMobileMenu();
      }
    });

    var touchStartX = 0;
    var touchStartY = 0;
    lightboxStageEl.addEventListener(
      'touchstart',
      function (e) {
        if (!e.touches || !e.touches.length) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    lightboxStageEl.addEventListener(
      'touchend',
      function (e) {
        if (!e.changedTouches || !e.changedTouches.length) return;
        var dx = e.changedTouches[0].clientX - touchStartX;
        var dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
          stepLightbox(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
     Mobile Navigation Drawer & Footer Controls
  ------------------------------------------------------------------------ */

  function openMobileMenu() {
    mobileDrawer.hidden = false;
    mobileToggleBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      mobileDrawer.classList.add('is-open');
    });
    mobileCloseBtn.focus();
  }

  function closeMobileMenu() {
    if (mobileDrawer.hidden) return;
    mobileDrawer.classList.remove('is-open');
    mobileToggleBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    setTimeout(function () {
      mobileDrawer.hidden = true;
    }, 260);
  }

  function initChromeControls() {
    if (footerCopyEl && config.site && config.site.copyright) {
      footerCopyEl.textContent = config.site.copyright;
    }

    if (backToTopBtn) {
      backToTopBtn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    if (mobileToggleBtn) {
      mobileToggleBtn.addEventListener('click', openMobileMenu);
    }
    if (mobileCloseBtn) {
      mobileCloseBtn.addEventListener('click', closeMobileMenu);
    }

    var mobileCloseTriggers = document.querySelectorAll('.mobile-nav-link, [data-mobile-close]');
    mobileCloseTriggers.forEach(function (el) {
      el.addEventListener('click', closeMobileMenu);
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
  ------------------------------------------------------------------------ */

  function waitForCloud(maxMs) {
    return new Promise(function (resolve) {
      if (window.PortfolioCloud) {
        resolve(window.PortfolioCloud);
        return;
      }
      var started = Date.now();
      var timer = window.setInterval(function () {
        if (window.PortfolioCloud) {
          window.clearInterval(timer);
          resolve(window.PortfolioCloud);
        } else if (Date.now() - started >= (maxMs || 3500)) {
          window.clearInterval(timer);
          resolve(null);
        }
      }, 60);
    });
  }

  function applyCloudPayload(payload) {
    if (!payload || !payload.config) return false;
    config = deepMerge(deepClone(defaultConfig), payload.config);
    if (config && config.worksSection) {
      config.worksSection.categories = [
        'ALL',
        'PYGMALION',
        'REFLECTION',
        'IN BLOOM',
        'STILL',
        'BEYOND',
      ];
    }
    if (Array.isArray(payload.projects) && payload.projects.length) {
      projects = payload.projects.map(function (p) {
        var next = deepClone(p);
        if (
          next &&
          (next.id === 'beyond' ||
            next.id === 'silent-poetry' ||
            (next.category || '').trim().toUpperCase() === 'BEYOND' ||
            (next.title || '').trim().toUpperCase() === 'BEYOND')
        ) {
          next.hideCraftNotes = true;
        }
        return next;
      });
      ensureStillProject();
    }
    if (payload.mediaMap) {
      Object.keys(payload.mediaMap).forEach(function (k) {
        state.cloudMediaCache[k] = payload.mediaMap[k];
      });
    }
    if (
      projects.length &&
      !projects.some(function (p) {
        return p.id === state.adminSelectedProjectId;
      })
    ) {
      state.adminSelectedProjectId = projects[0].id;
    }
    if (footerCopyEl && config.site && config.site.copyright) {
      footerCopyEl.textContent = config.site.copyright;
    }
    return true;
  }

  function syncFromCloud() {
    waitForCloud(10000).then(function (cloud) {
      if (!cloud) return;
      cloud.onAuthChange(function (user) {
        state.cloudUser = user
          ? {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || '',
              emailVerified: Boolean(user.emailVerified),
            }
          : null;
        if (parseRoute().name === 'admin' && isAdminAuthenticated() && !state.cloudPublishing) {
          refreshAdminView();
        }
      });

      cloud
        .loadPublishedPortfolio()
        .then(function (payload) {
          if (!payload) return;
          var isOnAdmin = parseRoute().name === 'admin';
          var hasLocalDraft = false;
          try {
            hasLocalDraft = Boolean(window.localStorage.getItem(STORAGE_KEY));
          } catch (_e) {
            hasLocalDraft = false;
          }
          // Public visitors always receive the latest globally published site.
          // Inside Admin, keep an in-progress local draft intact.
          if (!isOnAdmin || !hasLocalDraft) {
            if (applyCloudPayload(payload)) {
              if (!isOnAdmin) {
                renderCurrentRoute({ preserveScroll: true });
              } else if (isAdminAuthenticated()) {
                refreshAdminView();
              }
            }
          }
        })
        .catch(function () {
          // Graceful fallback to local/default data when offline
        });
    });
  }

  function init() {
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/home');
    }
    loadOverrides();
    initChromeControls();
    initAdminModalEvents();
    initLightboxEvents();
    window.addEventListener('hashchange', renderCurrentRoute);

    // Prevent browser from opening dragged files when dropping near upload zones
    document.addEventListener('dragover', function (e) {
      if (parseRoute().name === 'admin') {
        e.preventDefault();
      }
    });
    document.addEventListener('drop', function (e) {
      if (parseRoute().name === 'admin') {
        e.preventDefault();
      }
    });

    loadAllMediaBlobs().then(function () {
      renderCurrentRoute();
      syncFromCloud();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
