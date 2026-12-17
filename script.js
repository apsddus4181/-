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
    adminTab: 'media', // 'media' | 'works' | 'profile'
    adminSelectedProjectId: projects.length ? projects[0].id : '',
    adminStatusMsg: '',
    confirmReset: false,
    confirmDeleteProjectId: '',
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

  function getMediaBlob(key) {
    return openMediaDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = function () {
            resolve(req.result || null);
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

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(reader.result);
      };
      reader.onerror = function () {
        reject(new Error('Failed to read blob'));
      };
      reader.readAsDataURL(blob);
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
      if (parsed && Array.isArray(parsed.projects)) {
        projects = parsed.projects;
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
    return sanitizeHref(trimmed);
  }

  function isIdbRef(raw) {
    return typeof raw === 'string' && raw.indexOf('idb://') === 0;
  }

  function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) return '00:00';
    var mins = Math.floor(seconds / 60);
    var secs = Math.floor(seconds % 60);
    return (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;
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

  function renderWorksListMarkup(filtered) {
    if (!filtered.length) {
      return '<p class="works-empty">No works currently catalogued in this category.</p>';
    }

    return filtered
      .map(function (project, index) {
        var isReversed = index % 2 === 1;
        var rowClass = 'work-row' + (isReversed ? ' is-reversed' : '');
        var mediaReveal = isReversed ? 'reveal-from-right' : 'reveal-from-left';
        var frameClass =
          'work-image-link' +
          (project.coverOrientation === 'landscape' ? ' work-image-link--landscape' : '');
        var projectUrl = '#/works/' + encodeURIComponent(project.id);
        var coverSrc = resolveMediaSrc(project.coverImage);

        var mediaContent = coverSrc
          ? '<img src="' +
            escapeHtml(coverSrc) +
            '" alt="' +
            escapeHtml(project.coverAlt || project.title) +
            '" loading="lazy" />'
          : renderArchivalPlate(
              project.title || 'Untitled Study',
              'ARCHIVE PLATE ' + escapeHtml(project.number || String(index + 1).padStart(2, '0'))
            );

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
          '<div class="hairline-rule work-divider" aria-hidden="true"></div>' +
          '<p class="work-subtitle">' +
          escapeHtml(project.subtitle || '') +
          '</p>' +
          '<p class="work-description">' +
          escapeHtml(project.description || '') +
          '</p>' +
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
    var categories = worksCfg.categories || ['ALL', 'DRESS', 'FINE ART', 'PORTRAIT', 'DETAILS'];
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
      renderWorksListMarkup(filtered) +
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

  function renderFilmSection() {
    var film = config.film || {};
    var videoSrc = resolveMediaSrc(film.videoUrl);
    var posterSrc = resolveMediaSrc(film.posterUrl);
    var hasVideo = Boolean(videoSrc);

    var playerInner = hasVideo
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
    var gallery = Array.isArray(project.gallery) ? project.gallery : [];
    var coverSrc = resolveMediaSrc(project.coverImage);

    var slides = [
      {
        src: coverSrc,
        alt: project.coverAlt || project.title,
        title: project.title + ' — Key Plate',
        caption: project.description || project.subtitle || '',
      },
    ];
    gallery.forEach(function (item) {
      slides.push({
        src: resolveMediaSrc(item.src),
        alt: item.alt || project.title,
        title: item.plateTitle || project.title,
        caption: item.caption || '',
      });
    });
    state.lightboxSlides = slides;

    var coverFrameClass =
      'detail-cover-frame' +
      (project.coverOrientation === 'landscape' ? ' detail-cover-frame--landscape' : '');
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

    var spreadsHtml = gallery
      .map(function (plate, idx) {
        var slideIdx = idx + 1;
        var orientation = plate.orientation || 'portrait';
        var plateSrc = resolveMediaSrc(plate.src);
        var plateVisual = plateSrc
          ? '<img src="' +
            escapeHtml(plateSrc) +
            '" alt="' +
            escapeHtml(plate.alt || project.title) +
            '" loading="lazy" />'
          : renderArchivalPlate(
              plate.plateTitle || 'Archival Plate ' + (idx + 1),
              orientation.toUpperCase() + ' FORMAT'
            );

        if (orientation === 'wide') {
          return (
            '<div class="detail-wide-spread reveal-fade">' +
            '<button type="button" class="detail-plate-trigger" data-lightbox-index="' +
            slideIdx +
            '" aria-label="Open full-screen viewer for ' +
            escapeHtml(plate.plateTitle || project.title) +
            '">' +
            '<div class="spread-frame spread-frame--wide">' +
            plateVisual +
            '</div>' +
            '<div class="plate-caption-bar">' +
            '<span class="plate-caption-title">' +
            escapeHtml(plate.plateTitle || 'Wide Editorial Spread') +
            '</span>' +
            '<span class="plate-caption-hint">Click to enlarge</span>' +
            '</div>' +
            '</button>' +
            (plate.caption
              ? '<p class="detail-wide-caption">' + escapeHtml(plate.caption) + '</p>'
              : '') +
            '</div>'
          );
        }

        var isReversed = idx % 2 === 1;
        var frameModifier =
          orientation === 'landscape' ? 'spread-frame--landscape' : 'spread-frame--portrait';
        var pair = notePairs[idx % notePairs.length] || [];
        var notesMarkup = pair
          .filter(function (entry) {
            return Boolean(entry.value);
          })
          .map(function (entry) {
            return (
              '<div class="detail-note-item">' +
              '<h3 class="detail-note-label">' +
              escapeHtml(entry.label) +
              '</h3>' +
              '<p class="detail-note-text">' +
              escapeHtml(entry.value) +
              '</p>' +
              '</div>'
            );
          })
          .join('');

        return (
          '<div class="detail-zigzag' +
          (isReversed ? ' is-reversed' : '') +
          '">' +
          '<div class="detail-zigzag-media ' +
          (isReversed ? 'reveal-from-right' : 'reveal-from-left') +
          '">' +
          '<button type="button" class="detail-plate-trigger" data-lightbox-index="' +
          slideIdx +
          '" aria-label="Open full-screen viewer for ' +
          escapeHtml(plate.plateTitle || project.title) +
          '">' +
          '<div class="spread-frame ' +
          frameModifier +
          '">' +
          plateVisual +
          '</div>' +
          '<div class="plate-caption-bar">' +
          '<span class="plate-caption-title">' +
          escapeHtml(plate.plateTitle || 'Plate ' + (idx + 1)) +
          '</span>' +
          '<span class="plate-caption-hint">Click to enlarge</span>' +
          '</div>' +
          '</button>' +
          (plate.caption
            ? '<p class="detail-wide-caption">' + escapeHtml(plate.caption) + '</p>'
            : '') +
          '</div>' +
          '<div class="detail-zigzag-notes reveal-fade reveal-delayed">' +
          '<div class="detail-notes-block">' +
          notesMarkup +
          '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    var ledgerItems = [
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
      escapeHtml(project.title) +
      '</h1>' +
      '<p class="detail-subtitle">' +
      escapeHtml(project.subtitle || '') +
      '</p>' +
      '<div class="hairline-rule hairline-rule--centered" aria-hidden="true"></div>' +
      '<p class="detail-lead-kr">' +
      escapeHtml(project.description || '') +
      '</p>' +
      '</header>' +
      '<div class="detail-cover-wrap reveal-fade">' +
      '<button type="button" class="detail-plate-trigger" data-lightbox-index="0" aria-label="Open cover photograph in full-screen viewer">' +
      '<div class="' +
      coverFrameClass +
      '">' +
      coverVisual +
      '</div>' +
      '<div class="plate-caption-bar">' +
      '<span class="plate-caption-title">COLLECTION ' +
      escapeHtml(project.number || '') +
      ' · KEY PLATE</span>' +
      '<span class="plate-caption-hint">Click to enlarge</span>' +
      '</div>' +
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

  function renderAdminMediaTab() {
    var hero = config.hero || {};
    var about = config.about || {};
    var film = config.film || {};
    var contact = config.contact || {};

    var heroSrc = resolveMediaSrc(hero.image);
    var profileSrc = resolveMediaSrc(about.profileImage);
    var filmSrc = resolveMediaSrc(film.videoUrl);
    var posterSrc = resolveMediaSrc(film.posterUrl);
    var resumeSrc = resolveMediaSrc(contact.resumeUrl);

    return (
      '<div class="admin-grid-2">' +
      // Hero Portrait & Copy Card
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Hero Featured Portrait &amp; Copy</h2>' +
      '<p class="admin-panel-sub">사진을 미리보기 박스나 업로드 영역에 끌어다 놓으면 바로 등록됩니다.</p>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="hero">' +
      (heroSrc
        ? '<img src="' + escapeHtml(heroSrc) + '" alt="Hero preview" />'
        : renderArchivalPlate('Drop Hero Photograph Here', '3:4 PORTRAIT RECOMMENDED')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="hero">' +
      '<input type="file" accept="image/*" data-file-target="hero" aria-label="Upload hero image" />' +
      '<p class="admin-dropzone-text">CLICK OR DROP PHOTOGRAPH HERE</p>' +
      '<p class="admin-dropzone-hint">JPG, PNG, WEBP · 끌어다 놓으면 즉시 반영됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-hero-path">OR FILE PATH (assets/images/...)</label>' +
      '<input type="text" id="admin-hero-path" class="admin-input" data-path-target="hero" value="' +
      escapeHtml(isIdbRef(hero.image) ? '' : hero.image || '') +
      '" placeholder="assets/images/hero-dress.jpg" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="hero">REMOVE PHOTO</button>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">HERO KICKER</label>' +
      '<input type="text" class="admin-input" data-hero-field="kicker" value="' +
      escapeHtml(hero.kicker || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">BUTTON LABEL</label>' +
      '<input type="text" class="admin-input" data-hero-field="ctaLabel" value="' +
      escapeHtml(hero.ctaLabel || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">TITLE LINE 1 (REGULAR)</label>' +
      '<input type="text" class="admin-input" data-hero-field="titleRegular" value="' +
      escapeHtml(hero.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">TITLE LINE 2 (ITALIC)</label>' +
      '<input type="text" class="admin-input" data-hero-field="titleItalic" value="' +
      escapeHtml(hero.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">HERO INTRO COPY (ITALIC)</label>' +
      '<textarea class="admin-textarea" data-hero-field="description">' +
      escapeHtml(hero.description || '') +
      '</textarea>' +
      '</div>' +
      '</div>' +
      '</section>' +
      // About Profile Photo Card
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Photographer Portrait (About)</h2>' +
      '<p class="admin-panel-sub">ABOUT 페이지 왼쪽에 배치되는 작가 프로필·촬영 현장 사진입니다.</p>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="profile">' +
      (profileSrc
        ? '<img src="' + escapeHtml(profileSrc) + '" alt="Profile preview" />'
        : renderArchivalPlate('Drop Profile Photograph Here', '3:4 PORTRAIT RECOMMENDED')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="profile">' +
      '<input type="file" accept="image/*" data-file-target="profile" aria-label="Upload profile image" />' +
      '<p class="admin-dropzone-text">CLICK OR DROP PHOTOGRAPH HERE</p>' +
      '<p class="admin-dropzone-hint">JPG, PNG, WEBP · 끌어다 놓으면 즉시 반영됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-profile-path">OR FILE PATH (assets/images/...)</label>' +
      '<input type="text" id="admin-profile-path" class="admin-input" data-path-target="profile" value="' +
      escapeHtml(isIdbRef(about.profileImage) ? '' : about.profileImage || '') +
      '" placeholder="assets/images/profile.jpg" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="profile">REMOVE PHOTO</button>' +
      '</div>' +
      '</section>' +
      // Film Video & Poster Card
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Portfolio Film (16:9)</h2>' +
      '<p class="admin-panel-sub">영상 파일(MP4/WebM)을 아래 박스나 업로드 영역에 끌어다 놓으세요.</p>' +
      '<div class="admin-preview-box" data-drop-target="film">' +
      (filmSrc
        ? '<video src="' +
          escapeHtml(filmSrc) +
          '" controls playsinline' +
          (posterSrc ? ' poster="' + escapeHtml(posterSrc) + '"' : '') +
          '></video>'
        : renderArchivalPlate('Drop Video File Here', '16:9 MP4 / WEBM ARCHIVE')) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="film">' +
      '<input type="file" accept="video/mp4,video/webm,video/*" data-file-target="film" aria-label="Upload portfolio video" />' +
      '<p class="admin-dropzone-text">CLICK OR DROP VIDEO (MP4 / WEBM)</p>' +
      '<p class="admin-dropzone-hint">자동 재생 없이 16:9 플레이어에 즉시 반영됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-film-path">OR VIDEO PATH (assets/videos/...)</label>' +
      '<input type="text" id="admin-film-path" class="admin-input" data-path-target="film" value="' +
      escapeHtml(isIdbRef(film.videoUrl) ? '' : film.videoUrl || '') +
      '" placeholder="assets/videos/portfolio-film.mp4" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="film">REMOVE VIDEO</button>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<p class="admin-field-label">VIDEO POSTER THUMBNAIL (선택 사항)</p>' +
      '<div class="admin-dropzone" data-drop-target="film-poster">' +
      '<input type="file" accept="image/*" data-file-target="film-poster" aria-label="Upload film poster image" />' +
      '<p class="admin-dropzone-text">' +
      (posterSrc ? 'POSTER REGISTERED · DROP TO REPLACE' : 'DROP POSTER IMAGE HERE') +
      '</p>' +
      '<p class="admin-dropzone-hint">재생 전 화면에 보일 대표 썸네일 이미지</p>' +
      '</div>' +
      (posterSrc
        ? '<div class="admin-action-strip"><button type="button" class="admin-danger-link" data-clear-target="film-poster">REMOVE POSTER</button></div>'
        : '') +
      '<div class="admin-form-grid-2" style="margin-top:1.15rem;">' +
      '<div>' +
      '<label class="admin-field-label">FILM TITLE (REGULAR)</label>' +
      '<input type="text" class="admin-input" data-film-field="titleRegular" value="' +
      escapeHtml(film.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">FILM TITLE (ITALIC)</label>' +
      '<input type="text" class="admin-input" data-film-field="titleItalic" value="' +
      escapeHtml(film.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">ENGLISH QUOTE (ITALIC)</label>' +
      '<input type="text" class="admin-input" data-film-field="quote" value="' +
      escapeHtml(film.quote || '') +
      '" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">KOREAN SUBTITLE</label>' +
      '<input type="text" class="admin-input" data-film-field="koreanSubtitle" value="' +
      escapeHtml(film.koreanSubtitle || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '</section>' +
      // Resume PDF Card
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Resume Document (PDF)</h2>' +
      '<p class="admin-panel-sub">CONTACT 페이지의 이력서 PDF를 끌어다 놓아 등록하세요.</p>' +
      '<div class="admin-preview-box" data-drop-target="resume">' +
      renderArchivalPlate(
        resumeSrc ? contact.resumeFileName || 'Resume PDF Ready' : 'Drop Resume PDF Here',
        resumeSrc ? 'ACTIVE DOWNLOAD' : 'PDF ARCHIVE'
      ) +
      '</div>' +
      '<div class="admin-dropzone" data-drop-target="resume">' +
      '<input type="file" accept="application/pdf" data-file-target="resume" aria-label="Upload resume PDF" />' +
      '<p class="admin-dropzone-text">CLICK OR DROP RESUME PDF</p>' +
      '<p class="admin-dropzone-hint">PDF 파일을 놓으면 즉시 다운로드 버튼이 활성화됩니다</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-resume-path">OR DOCUMENT PATH (assets/documents/...)</label>' +
      '<input type="text" id="admin-resume-path" class="admin-input" data-path-target="resume" value="' +
      escapeHtml(isIdbRef(contact.resumeUrl) ? '' : contact.resumeUrl || '') +
      '" placeholder="assets/documents/han-seungyeon-resume.pdf" />' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" data-clear-target="resume">REMOVE PDF</button>' +
      '</div>' +
      '</section>' +
      '</div>'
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
          (idx < 2 ? ' · HOME' : '') +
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
          '>↑ UP</button>' +
          '<button type="button" class="admin-danger-link" style="color:var(--text-muted);border-color:transparent;" data-move-project="' +
          idx +
          '" data-dir="1"' +
          (idx === projects.length - 1 ? ' disabled' : '') +
          '>↓ DOWN</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    if (!selected) {
      return (
        '<div class="admin-panel">' +
        '<p class="admin-panel-sub">등록된 작품이 없습니다. 새 작품을 추가해 주세요.</p>' +
        '<button type="button" class="btn-outline" id="admin-add-project-btn">+ ADD NEW PROJECT</button>' +
        '</div>'
      );
    }

    var coverSrc = resolveMediaSrc(selected.coverImage);
    var gallery = Array.isArray(selected.gallery) ? selected.gallery : [];
    var details = selected.details || {};

    var platesHtml = gallery.length
      ? gallery
          .map(function (plate, idx) {
            var pSrc = resolveMediaSrc(plate.src);
            return (
              '<div class="admin-plate-card" data-plate-idx="' +
              idx +
              '" data-drop-plate="' +
              idx +
              '">' +
              '<div>' +
              '<div class="admin-plate-thumb" data-drop-plate="' +
              idx +
              '">' +
              (pSrc
                ? '<img src="' + escapeHtml(pSrc) + '" alt="Plate preview" />'
                : renderArchivalPlate('Drop Photo Here', 'PLATE ' + (idx + 1))) +
              '</div>' +
              '<div class="admin-action-strip">' +
              '<label class="text-link-arrow" style="cursor:pointer;">REPLACE' +
              '<input type="file" accept="image/*" data-replace-plate="' +
              idx +
              '" style="display:none;" />' +
              '</label>' +
              '</div>' +
              '</div>' +
              '<div>' +
              '<div class="admin-form-grid-2">' +
              '<div>' +
              '<label class="admin-field-label">PLATE TITLE</label>' +
              '<input type="text" class="admin-input" data-plate-field="plateTitle" data-plate-idx="' +
              idx +
              '" value="' +
              escapeHtml(plate.plateTitle || '') +
              '" />' +
              '</div>' +
              '<div>' +
              '<label class="admin-field-label">ORIENTATION</label>' +
              '<select class="admin-select" data-plate-field="orientation" data-plate-idx="' +
              idx +
              '">' +
              '<option value="portrait"' +
              (plate.orientation === 'portrait' ? ' selected' : '') +
              '>Portrait (3:4)</option>' +
              '<option value="landscape"' +
              (plate.orientation === 'landscape' ? ' selected' : '') +
              '>Landscape (3:2)</option>' +
              '<option value="wide"' +
              (plate.orientation === 'wide' ? ' selected' : '') +
              '>Wide Spread (16:9)</option>' +
              '</select>' +
              '</div>' +
              '</div>' +
              '<div class="admin-field-row">' +
              '<label class="admin-field-label">CAPTION</label>' +
              '<input type="text" class="admin-input" data-plate-field="caption" data-plate-idx="' +
              idx +
              '" value="' +
              escapeHtml(plate.caption || '') +
              '" />' +
              '</div>' +
              '<div class="admin-field-row">' +
              '<label class="admin-field-label">OR IMAGE PATH (assets/images/projects/...)</label>' +
              '<input type="text" class="admin-input" data-plate-path="' +
              idx +
              '" value="' +
              escapeHtml(isIdbRef(plate.src) ? '' : plate.src || '') +
              '" placeholder="assets/images/projects/photo.jpg" />' +
              '</div>' +
              '<div class="admin-action-strip">' +
              '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" data-move-plate="' +
              idx +
              '" data-dir="-1"' +
              (idx === 0 ? ' disabled' : '') +
              '>MOVE UP ↑</button>' +
              '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" data-move-plate="' +
              idx +
              '" data-dir="1"' +
              (idx === gallery.length - 1 ? ' disabled' : '') +
              '>MOVE DOWN ↓</button>' +
              '<button type="button" class="admin-danger-link" data-remove-plate="' +
              idx +
              '">DELETE PLATE</button>' +
              '</div>' +
              '</div>' +
              '</div>'
            );
          })
          .join('')
      : '<p class="admin-panel-sub" style="margin-top:1rem;">아직 상세 갤러리 플레이트가 없습니다. 아래 박스에 여러 장의 사진을 한 번에 끌어다 놓아 추가할 수 있습니다.</p>';

    var deleteProjectControl =
      state.confirmDeleteProjectId === selected.id
        ? '<span class="admin-inline-confirm">이 작품을 삭제할까요? ' +
          '<button type="button" class="admin-danger-link" id="admin-confirm-delete-project">삭제 확인</button>' +
          '<button type="button" class="admin-danger-link" style="color:var(--text-muted);" id="admin-cancel-delete-project">취소</button>' +
          '</span>'
        : '<button type="button" class="admin-danger-link" id="admin-request-delete-project">DELETE PROJECT</button>';

    return (
      '<div class="admin-works-layout">' +
      '<aside class="admin-project-sidebar">' +
      '<p class="kicker" style="margin-bottom:0.25rem;">COLLECTIONS (' +
      projects.length +
      ')</p>' +
      '<p class="admin-panel-sub" style="margin-bottom:0.75rem;font-size:0.8rem;">상위 2개 작품이 HOME에 표시됩니다.</p>' +
      '<div class="admin-project-list">' +
      sidebarItems +
      '</div>' +
      '<button type="button" class="btn-outline admin-btn-sm" style="width:100%;" id="admin-add-project-btn">+ ADD NEW PROJECT</button>' +
      '</aside>' +
      '<div class="admin-panel">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;margin-bottom:1.5rem;padding-bottom:1.25rem;border-bottom:1px solid var(--border-line);">' +
      '<div>' +
      '<p class="kicker" style="margin-bottom:0.25rem;">EDIT COLLECTION ' +
      escapeHtml(selected.number || '') +
      '</p>' +
      '<h2 class="admin-panel-title" style="margin:0;">' +
      escapeHtml(selected.title || 'Untitled') +
      '</h2>' +
      '</div>' +
      '<div class="admin-action-strip" style="margin:0;">' +
      '<a href="#/works/' +
      encodeURIComponent(selected.id) +
      '" class="text-link-arrow">VIEW DETAIL PAGE →</a>' +
      deleteProjectControl +
      '</div>' +
      '</div>' +
      // Cover Image Upload
      '<div class="admin-grid-2" style="margin-bottom:2rem;">' +
      '<div>' +
      '<div class="admin-preview-box admin-preview-box--portrait" data-drop-target="project-cover">' +
      (coverSrc
        ? '<img src="' + escapeHtml(coverSrc) + '" alt="Cover preview" />'
        : renderArchivalPlate('Drop Cover Photo Here', 'COLLECTION COVER')) +
      '</div>' +
      '</div>' +
      '<div>' +
      '<p class="admin-field-label">COVER PHOTOGRAPH (대표 사진)</p>' +
      '<div class="admin-dropzone" data-drop-target="project-cover">' +
      '<input type="file" accept="image/*" data-file-target="project-cover" aria-label="Upload project cover" />' +
      '<p class="admin-dropzone-text">CLICK OR DROP COVER PHOTOGRAPH</p>' +
      '<p class="admin-dropzone-hint">왼쪽 미리보기 박스나 이곳에 사진을 끌어다 놓으세요</p>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">OR COVER FILE PATH</label>' +
      '<input type="text" class="admin-input" id="admin-proj-cover-path" value="' +
      escapeHtml(isIdbRef(selected.coverImage) ? '' : selected.coverImage || '') +
      '" placeholder="assets/images/projects/cover.jpg" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">COVER ORIENTATION</label>' +
      '<select class="admin-select" data-proj-field="coverOrientation">' +
      '<option value="portrait"' +
      (selected.coverOrientation !== 'landscape' ? ' selected' : '') +
      '>Portrait (4:5)</option>' +
      '<option value="landscape"' +
      (selected.coverOrientation === 'landscape' ? ' selected' : '') +
      '>Landscape (4:3)</option>' +
      '</select>' +
      '</div>' +
      '<div class="admin-action-strip">' +
      '<button type="button" class="admin-danger-link" id="admin-clear-proj-cover">REMOVE COVER PHOTO</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      // Metadata Form
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">COLLECTION NUMBER</label>' +
      '<input type="text" class="admin-input" data-proj-field="number" value="' +
      escapeHtml(selected.number || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">FILTER CATEGORY</label>' +
      '<select class="admin-select" data-proj-field="category">' +
      ['DRESS', 'FINE ART', 'PORTRAIT', 'DETAILS']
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
      '<label class="admin-field-label">DISPLAY CATEGORY LABEL</label>' +
      '<input type="text" class="admin-input" data-proj-field="categoryLabel" value="' +
      escapeHtml(selected.categoryLabel || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">PROJECT TITLE (ENGLISH)</label>' +
      '<input type="text" class="admin-input" data-proj-field="title" value="' +
      escapeHtml(selected.title || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">ENGLISH SUBTITLE (ITALIC)</label>' +
      '<input type="text" class="admin-input" data-proj-field="subtitle" value="' +
      escapeHtml(selected.subtitle || '') +
      '" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">KOREAN DESCRIPTION (작품 설명)</label>' +
      '<textarea class="admin-textarea" data-proj-field="description">' +
      escapeHtml(selected.description || '') +
      '</textarea>' +
      '</div>' +
      // Production Notes
      '<div style="margin-top:2.25rem;padding-top:1.75rem;border-top:1px solid var(--border-line);">' +
      '<h3 class="admin-panel-title" style="font-size:1.35rem;">Interview Craft Notes (제작 과정)</h3>' +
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
      '<label class="admin-field-label">COLOR & RETOUCHING · 색보정 및 리터칭</label>' +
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
      '</div>' +
      // Detail Gallery Plates
      '<div style="margin-top:2.5rem;padding-top:2rem;border-top:1px solid var(--border-line);">' +
      '<h3 class="admin-panel-title" style="font-size:1.35rem;">Detail Gallery Plates (' +
      gallery.length +
      ')</h3>' +
      '<p class="admin-panel-sub">여러 장의 사진을 끌어다 놓거나 각 플레이트 카드 위에 새 사진을 놓아 바로 교체할 수 있습니다.</p>' +
      '<div class="admin-dropzone" data-drop-target="project-gallery">' +
      '<input type="file" accept="image/*" multiple data-file-target="project-gallery" aria-label="Upload multiple gallery photos" />' +
      '<p class="admin-dropzone-text">+ CLICK OR DROP DETAIL PHOTOGRAPHS (MULTIPLE)</p>' +
      '<p class="admin-dropzone-hint">여러 장을 동시에 선택하거나 끌어다 놓으면 갤러리에 즉시 추가됩니다</p>' +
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
          '<label class="admin-field-label">EXPERIENCE TITLE</label>' +
          '<input type="text" class="admin-input" data-exp-field="title" data-exp-idx="' +
          idx +
          '" value="' +
          escapeHtml(exp.title || '') +
          '" />' +
          '</div>' +
          '<div>' +
          '<label class="admin-field-label">SUBTITLE / ROLE</label>' +
          '<input type="text" class="admin-input" data-exp-field="subtitle" data-exp-idx="' +
          idx +
          '" value="' +
          escapeHtml(exp.subtitle || '') +
          '" />' +
          '</div>' +
          '</div>' +
          '<div class="admin-field-row">' +
          '<label class="admin-field-label">DESCRIPTION</label>' +
          '<textarea class="admin-textarea" data-exp-field="description" data-exp-idx="' +
          idx +
          '">' +
          escapeHtml(exp.description || '') +
          '</textarea>' +
          '</div>' +
          '<div class="admin-action-strip">' +
          '<button type="button" class="admin-danger-link" data-remove-exp="' +
          idx +
          '">REMOVE EXPERIENCE</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="admin-grid-2">' +
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Contact Details &amp; Heading</h2>' +
      '<p class="admin-panel-sub">CONTACT 페이지 문구와 실제 연락처를 직접 수정합니다.</p>' +
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">TITLE LINE 1</label>' +
      '<input type="text" class="admin-input" data-contact-field="titleRegular" value="' +
      escapeHtml(contact.titleRegular || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">TITLE LINE 2 (ITALIC)</label>' +
      '<input type="text" class="admin-input" data-contact-field="titleItalic" value="' +
      escapeHtml(contact.titleItalic || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">ENGLISH SUBTITLE</label>' +
      '<input type="text" class="admin-input" data-contact-field="englishSubtitle" value="' +
      escapeHtml(contact.englishSubtitle || '') +
      '" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label">KOREAN SUBTITLE</label>' +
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
      '<label class="admin-field-label" for="admin-contact-ighandle">INSTAGRAM HANDLE</label>' +
      '<input type="text" id="admin-contact-ighandle" class="admin-input" data-contact-field="instagramHandle" value="' +
      escapeHtml(contact.instagramHandle || '') +
      '" placeholder="@hanseungyeon" />' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-contact-igurl">INSTAGRAM URL</label>' +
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
      '</section>' +
      '<section class="admin-panel">' +
      '<h2 class="admin-panel-title">Photographer Bio &amp; Education</h2>' +
      '<p class="admin-panel-sub">ABOUT 페이지의 작가 정보, 학력, 역량, 경력을 수정합니다.</p>' +
      '<div class="admin-form-grid-2">' +
      '<div>' +
      '<label class="admin-field-label">PHOTOGRAPHER NAME</label>' +
      '<input type="text" class="admin-input" data-about-field="name" value="' +
      escapeHtml(about.name || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">ROLE / TITLE</label>' +
      '<input type="text" class="admin-input" data-about-field="role" value="' +
      escapeHtml(about.role || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">EDUCATION · SCHOOL</label>' +
      '<input type="text" class="admin-input" data-edu-field="school" value="' +
      escapeHtml(edu.school || '') +
      '" />' +
      '</div>' +
      '<div>' +
      '<label class="admin-field-label">EDUCATION · MAJOR</label>' +
      '<input type="text" class="admin-input" data-edu-field="major" value="' +
      escapeHtml(edu.major || '') +
      '" />' +
      '</div>' +
      '</div>' +
      '<div class="admin-field-row">' +
      '<label class="admin-field-label" for="admin-about-bio">BIO PARAGRAPHS (줄바꿈으로 문단 구분)</label>' +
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
      '<label class="admin-field-label" for="admin-about-tools">TOOLS &amp; EQUIPMENT (한 줄에 하나씩)</label>' +
      '<textarea id="admin-about-tools" class="admin-textarea" style="min-height:95px;">' +
      escapeHtml(toolsText) +
      '</textarea>' +
      '</div>' +
      '<div class="admin-section-divider">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">' +
      '<span class="admin-field-label" style="margin:0;">EXPERIENCE ITEMS</span>' +
      '<button type="button" class="btn-outline admin-btn-sm" id="admin-add-exp-btn">+ ADD EXPERIENCE</button>' +
      '</div>' +
      expCardsHtml +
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
      : '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" id="admin-request-reset">RESET CHANGES</button>';

    var tabContent = '';
    if (state.adminTab === 'media') {
      tabContent = renderAdminMediaTab();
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
        '<button type="button" class="admin-danger-link" style="color:var(--text-muted);border-color:transparent;" id="admin-dismiss-status">CLOSE</button>' +
        '</div>'
      : '';

    return (
      '<section class="admin-page view-transition" aria-label="Portfolio Admin Dashboard">' +
      '<header class="admin-header">' +
      '<div>' +
      '<p class="kicker">ARCHIVE MANAGEMENT</p>' +
      '<h1 class="page-title" style="font-size:clamp(2.4rem,4.2vw,4rem);">Portfolio <span class="serif-italic">Admin.</span></h1>' +
      '</div>' +
      '<div class="admin-header-actions">' +
      '<button type="button" class="btn-outline admin-btn-sm" id="admin-save-now-btn">SAVE CHANGES</button>' +
      '<a href="#/home" class="btn-outline admin-btn-sm">VIEW LIVE SITE <span aria-hidden="true">→</span></a>' +
      '<button type="button" class="btn-outline admin-btn-sm" id="admin-export-data-btn">EXPORT data.js <span aria-hidden="true">↓</span></button>' +
      resetControl +
      '<button type="button" class="btn-outline btn-outline--muted admin-btn-sm" id="admin-logout-btn">LOCK ADMIN</button>' +
      '</div>' +
      '</header>' +
      statusBanner +
      '<div class="admin-tabs" role="tablist">' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'media' ? ' is-active' : '') +
      '" data-admin-tab="media">FEATURED MEDIA &amp; COPY · 대표 사진·영상</button>' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'works' ? ' is-active' : '') +
      '" data-admin-tab="works">WORKS &amp; GALLERY · 작품 관리</button>' +
      '<button type="button" class="admin-tab-btn' +
      (state.adminTab === 'profile' ? ' is-active' : '') +
      '" data-admin-tab="profile">PROFILE &amp; CONTACT · 소개·연락처</button>' +
      '</div>' +
      tabContent +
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

  function processMediaUpload(target, files, plateIdx) {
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
        refreshAdminView(newPlates.length + '장의 갤러리 사진이 추가되었습니다.');
      });
      return;
    }

    if (target === 'plate-replace' && plateIdx !== undefined) {
      var targetProj = projects.find(function (p) {
        return p.id === state.adminSelectedProjectId;
      });
      if (!targetProj || !targetProj.gallery || !targetProj.gallery[plateIdx]) return;
      var plateKey = 'proj_' + targetProj.id + '_plate_' + Date.now();
      saveMediaBlob(plateKey, files[0]).then(function (ref) {
        targetProj.gallery[plateIdx].src = ref;
        saveOverrides();
        refreshAdminView('갤러리 사진이 교체되었습니다.');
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

  function exportUpdatedDataJs() {
    var exportConfig = deepClone(config);
    var exportProjects = deepClone(projects);

    var tasks = [];

    function resolveExportValue(val, setter) {
      if (!isIdbRef(val)) return;
      var key = val.slice(6);
      tasks.push(
        getMediaBlob(key).then(function (blob) {
          if (!blob) return;
          return blobToDataUrl(blob).then(function (dataUrl) {
            setter(dataUrl);
          });
        })
      );
    }

    if (exportConfig.hero) {
      resolveExportValue(exportConfig.hero.image, function (d) {
        exportConfig.hero.image = d;
      });
    }
    if (exportConfig.about) {
      resolveExportValue(exportConfig.about.profileImage, function (d) {
        exportConfig.about.profileImage = d;
      });
    }
    if (exportConfig.film) {
      resolveExportValue(exportConfig.film.videoUrl, function (d) {
        exportConfig.film.videoUrl = d;
      });
      resolveExportValue(exportConfig.film.posterUrl, function (d) {
        exportConfig.film.posterUrl = d;
      });
    }
    if (exportConfig.contact) {
      resolveExportValue(exportConfig.contact.resumeUrl, function (d) {
        exportConfig.contact.resumeUrl = d;
      });
    }

    exportProjects.forEach(function (proj) {
      resolveExportValue(proj.coverImage, function (d) {
        proj.coverImage = d;
      });
      if (Array.isArray(proj.gallery)) {
        proj.gallery.forEach(function (pl) {
          resolveExportValue(pl.src, function (d) {
            pl.src = d;
          });
        });
      }
    });

    Promise.all(tasks).then(function () {
      var fileContent =
        '/**\n' +
        ' * HAN SEUNGYEON PHOTOGRAPHY — Exported Portfolio Data\n' +
        ' * GitHub / Netlify 배포 시 기존 data.js 파일을 이 파일로 교체하세요.\n' +
        ' */\n\n' +
        'window.PORTFOLIO_CONFIG = ' +
        JSON.stringify(exportConfig, null, 2) +
        ';\n\n' +
        'window.PORTFOLIO_PROJECTS = ' +
        JSON.stringify(exportProjects, null, 2) +
        ';\n';

      var blob = new Blob([fileContent], { type: 'application/javascript;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'data.js';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      refreshAdminView('업데이트된 data.js 파일을 다운로드했습니다. Netlify 배포 시 프로젝트의 data.js와 교체해 주세요.');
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

    var saveNowBtn = document.getElementById('admin-save-now-btn');
    if (saveNowBtn) {
      saveNowBtn.addEventListener('click', function () {
        saveOverrides();
        refreshAdminView('모든 수정 사항이 저장되어 사이트에 즉시 반영되었습니다.');
      });
    }

    var logoutBtn = document.getElementById('admin-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        setAdminAuthenticated(false);
        window.location.hash = '#/home';
      });
    }

    var exportBtn = document.getElementById('admin-export-data-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportUpdatedDataJs);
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
        clearAllMediaBlobs().then(function () {
          try {
            window.localStorage.removeItem(STORAGE_KEY);
          } catch (_e) {
            // ignore
          }
          config = deepClone(defaultConfig);
          projects = deepClone(defaultProjects);
          state.adminSelectedProjectId = projects.length ? projects[0].id : '';
          state.confirmReset = false;
          refreshAdminView('모든 변경 사항을 data.js 기본값으로 초기화했습니다.');
        });
      });
    }

    // Tab switching
    document.querySelectorAll('[data-admin-tab]').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        state.adminTab = tabBtn.getAttribute('data-admin-tab') || 'media';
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
      bindDropTarget(el, 'plate-replace', idx);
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
          category: 'DRESS',
          categoryLabel: 'DRESS EDITORIAL',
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

      document.querySelectorAll('[data-plate-path]').forEach(function (el) {
        el.addEventListener('change', function () {
          var idx = parseInt(el.getAttribute('data-plate-path') || '0', 10);
          if (selectedProj.gallery && selectedProj.gallery[idx]) {
            selectedProj.gallery[idx].src = el.value.trim();
            saveOverrides();
            refreshAdminView('플레이트 이미지 경로가 업데이트되었습니다.');
          }
        });
      });

      document.querySelectorAll('[data-replace-plate]').forEach(function (input) {
        input.addEventListener('change', function () {
          var idx = parseInt(input.getAttribute('data-replace-plate') || '0', 10);
          processMediaUpload('plate-replace', input.files, idx);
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
          refreshAdminView('사진 순서가 변경되었습니다.');
        });
      });

      document.querySelectorAll('[data-remove-plate]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = parseInt(btn.getAttribute('data-remove-plate') || '0', 10);
          if (!selectedProj.gallery || !selectedProj.gallery[idx]) return;
          var removed = selectedProj.gallery.splice(idx, 1)[0];
          var cleanup = isIdbRef(removed.src)
            ? deleteMediaBlob(removed.src.slice(6))
            : Promise.resolve();
          cleanup.then(function () {
            saveOverrides();
            refreshAdminView('갤러리 플레이트가 삭제되었습니다.');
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
      if (rect.top < window.innerHeight * 0.95) {
        el.classList.add('is-visible');
      } else {
        state.revealObserver.observe(el);
      }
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

        worksListEl.innerHTML = renderWorksListMarkup(getFilteredProjects(nextCategory));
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

  function renderCurrentRoute() {
    var route = parseRoute();
    updateActiveNav(route.name);

    var html = '';
    if (route.name === 'home') {
      html =
        '<div class="view-transition">' +
        renderHeroSection() +
        renderWorksSection({ id: 'home-works', standalone: false, homePreview: true }) +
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
    window.scrollTo({ top: 0, behavior: 'auto' });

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
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
