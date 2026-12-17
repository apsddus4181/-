/**
 * HAN SEUNGYEON PHOTOGRAPHY — Vanilla JavaScript Application
 * Hash Routing · Zigzag Editorial Gallery · Project Detail · Fullscreen Lightbox · Film Controls
 */

(function () {
  'use strict';

  var config = window.PORTFOLIO_CONFIG || {};
  var projects = Array.isArray(window.PORTFOLIO_PROJECTS) ? window.PORTFOLIO_PROJECTS : [];

  var mainEl = document.getElementById('main-content');
  var footerCopyEl = document.getElementById('footer-copy');
  var backToTopBtn = document.getElementById('back-to-top-btn');
  var mobileToggleBtn = document.getElementById('mobile-menu-toggle');
  var mobileCloseBtn = document.getElementById('mobile-menu-close');
  var mobileDrawer = document.getElementById('mobile-nav-drawer');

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
    revealObserver: null,
  };

  /* ------------------------------------------------------------------------
     Utilities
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
  }

  /* ------------------------------------------------------------------------
     Section Renderers
  ------------------------------------------------------------------------ */

  function renderHeroSection() {
    var hero = config.hero || {};
    var mediaHtml = hero.image
      ? '<img src="' +
        escapeHtml(hero.image) +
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

        var mediaContent = project.coverImage
          ? '<img src="' +
            escapeHtml(project.coverImage) +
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
    var filtered = getFilteredProjects(state.activeCategory);
    var standaloneClass = options && options.standalone ? ' works-section--standalone' : '';
    var sectionId = options && options.id ? ' id="' + options.id + '"' : '';

    var filterButtons = categories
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
      .join('');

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
      '<div class="filter-bar reveal-fade" role="group" aria-label="Filter works by category">' +
      filterButtons +
      '</div>' +
      '<div class="works-list" id="works-list">' +
      renderWorksListMarkup(filtered) +
      '</div>' +
      '</section>'
    );
  }

  function renderAboutSection() {
    var about = config.about || {};
    var portraitHtml = about.profileImage
      ? '<img src="' +
        escapeHtml(about.profileImage) +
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
    var hasVideo = Boolean(film.videoUrl);

    var playerInner = hasVideo
      ? '<div class="film-aspect-box">' +
        '<video id="portfolio-film-video" class="film-video" playsinline preload="metadata"' +
        (film.posterUrl ? ' poster="' + escapeHtml(film.posterUrl) + '"' : '') +
        '>' +
        '<source src="' +
        escapeHtml(film.videoUrl) +
        '" type="video/mp4" />' +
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

    var emailRow = contact.email
      ? '<a href="mailto:' +
        escapeHtml(contact.email) +
        '" class="contact-value">' +
        escapeHtml(contact.email) +
        '</a>'
      : '<span class="contact-value contact-value--pending">등록 예정 · Email to be updated</span>';

    var instagramRow =
      contact.instagramUrl && contact.instagramHandle
        ? '<a href="' +
          escapeHtml(contact.instagramUrl) +
          '" target="_blank" rel="noopener noreferrer" class="contact-value">' +
          escapeHtml(contact.instagramHandle) +
          '</a>'
        : contact.instagramUrl
        ? '<a href="' +
          escapeHtml(contact.instagramUrl) +
          '" target="_blank" rel="noopener noreferrer" class="contact-value">' +
          escapeHtml(contact.instagramUrl) +
          '</a>'
        : '<span class="contact-value contact-value--pending">등록 예정 · Instagram to be updated</span>';

    var phoneRow = contact.phone
      ? '<a href="tel:' +
        escapeHtml(contact.phone.replace(/[^+\d]/g, '')) +
        '" class="contact-value">' +
        escapeHtml(contact.phone) +
        '</a>'
      : '<span class="contact-value contact-value--pending">등록 예정 · Phone to be updated</span>';

    var resumeControl = contact.resumeUrl
      ? '<a href="' +
        escapeHtml(contact.resumeUrl) +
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

    // Build lightbox slide array: cover plate first, then gallery plates
    var slides = [
      {
        src: project.coverImage || '',
        alt: project.coverAlt || project.title,
        title: project.title + ' — Key Plate',
        caption: project.description || project.subtitle || '',
      },
    ];
    gallery.forEach(function (item) {
      slides.push({
        src: item.src || '',
        alt: item.alt || project.title,
        title: item.plateTitle || project.title,
        caption: item.caption || '',
      });
    });
    state.lightboxSlides = slides;

    var coverFrameClass =
      'detail-cover-frame' +
      (project.coverOrientation === 'landscape' ? ' detail-cover-frame--landscape' : '');
    var coverVisual = project.coverImage
      ? '<img src="' +
        escapeHtml(project.coverImage) +
        '" alt="' +
        escapeHtml(project.coverAlt || project.title) +
        '" loading="eager" />'
      : renderArchivalPlate(
          project.title + ' · Key Plate',
          'COLLECTION ' + escapeHtml(project.number || '')
        );

    // Pair narrative notes alongside zigzag gallery plates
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
        var plateVisual = plate.src
          ? '<img src="' +
            escapeHtml(plate.src) +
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
      noteEl.textContent = '이력서 PDF 파일이 data.js에 등록되면 즉시 다운로드할 수 있습니다.';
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
        renderWorksSection({ id: 'home-works', standalone: false }) +
        renderAboutSection() +
        renderFilmSection() +
        renderContactSection() +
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
    }

    mainEl.innerHTML = html;
    window.scrollTo({ top: 0, behavior: 'auto' });

    wireHeroScroll();
    wireWorksFilter();
    wireFilmControls();
    wireResumePendingNotice();
    wireProjectLightboxTriggers();
    setupRevealAnimations();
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
      } else if (!mobileDrawer.hidden && e.key === 'Escape') {
        closeMobileMenu();
      }
    });

    // Touch swipe for mobile devices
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
    initChromeControls();
    initLightboxEvents();
    window.addEventListener('hashchange', renderCurrentRoute);
    renderCurrentRoute();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
