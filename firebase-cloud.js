/**
 * HAN SEUNGYEON PHOTOGRAPHY — Firebase Cloud Sync (Zero-Build ES Module)
 * Enables global publishing from Admin so changes reflect across Netlify & all devices.
 */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

const MAX_DATA_URL_LENGTH = 780000; // Safely below rules cap (900000) and Firestore 1 MiB limit

let app = null;
let db = null;
let auth = null;
let googleProvider = null;
let initPromise = null;
let authListeners = [];
let currentUser = null;
const memoryMediaCache = Object.create(null);

function sanitizeId(raw, fallbackPrefix) {
  const base = String(raw || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  if (base) return base;
  return (fallbackPrefix || 'item') + '_' + Date.now().toString(36);
}

function clampStr(val, maxLen) {
  if (val === null || val === undefined) return '';
  return String(val).slice(0, maxLen);
}

function isFsRef(val) {
  return typeof val === 'string' && val.indexOf('fs://') === 0;
}

function isIdbRef(val) {
  return typeof val === 'string' && val.indexOf('idb://') === 0;
}

function isDataRef(val) {
  return typeof val === 'string' && val.indexOf('data:') === 0;
}

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth && auth.currentUser ? auth.currentUser.uid : null,
      email: auth && auth.currentUser ? auth.currentUser.email : null,
      emailVerified: auth && auth.currentUser ? auth.currentUser.emailVerified : null,
      isAnonymous: auth && auth.currentUser ? auth.currentUser.isAnonymous : null,
      tenantId: auth && auth.currentUser ? auth.currentUser.tenantId : null,
      providerInfo:
        auth && auth.currentUser && Array.isArray(auth.currentUser.providerData)
          ? auth.currentUser.providerData.map(function (p) {
              return { providerId: p.providerId, email: p.email };
            })
          : [],
    },
    operationType: operationType,
    path: path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.indexOf('the client is offline') !== -1) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

async function ensureInit() {
  if (initPromise) return initPromise;
  initPromise = (async function () {
    const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Missing firebase-applet-config.json');
    }
    const cfg = await res.json();
    app = getApps().length ? getApp() : initializeApp(cfg);
    // CRITICAL: Always pass cfg.firestoreDatabaseId
    db = getFirestore(app, cfg.firestoreDatabaseId);
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    onAuthStateChanged(auth, function (user) {
      currentUser = user || null;
      authListeners.forEach(function (fn) {
        try {
          fn(currentUser);
        } catch (_e) {
          // ignore listener errors
        }
      });
    });

    if (typeof window !== 'undefined') {
      testConnection();
    }

    return { app: app, db: db, auth: auth };
  })().catch(function (err) {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

function getUserSummary(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    emailVerified: Boolean(user.emailVerified),
  };
}

function loadImageElement(srcUrl) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () {
      resolve(img);
    };
    img.onerror = function () {
      reject(new Error('Image decode failed'));
    };
    img.src = srcUrl;
  });
}

function readBlobAsDataUrl(blob) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      resolve(String(reader.result || ''));
    };
    reader.onerror = function () {
      reject(new Error('Failed to read file'));
    };
    reader.readAsDataURL(blob);
  });
}

async function compressBlobForFirestore(blob) {
  if (!blob) return null;
  const type = String(blob.type || '').toLowerCase();

  if (type.indexOf('video/') === 0) {
    return { skipped: true, reason: 'video' };
  }

  if (type === 'application/pdf') {
    const pdfUrl = await readBlobAsDataUrl(blob);
    if (pdfUrl.length <= MAX_DATA_URL_LENGTH) {
      return { dataUrl: pdfUrl, mimeType: 'application/pdf' };
    }
    return { skipped: true, reason: 'pdf_too_large' };
  }

  if (type.indexOf('image/') !== 0 && type !== '') {
    return { skipped: true, reason: 'unsupported' };
  }

  // Try direct dataUrl first if already small supported image
  if (
    (type === 'image/jpeg' || type === 'image/webp' || type === 'image/png') &&
    blob.size <= 350000
  ) {
    const rawUrl = await readBlobAsDataUrl(blob);
    if (rawUrl.length <= MAX_DATA_URL_LENGTH) {
      return { dataUrl: rawUrl, mimeType: type };
    }
  }

  // Resize & compress onto offscreen canvas for crisp cross-device sync under 1 MiB
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(objectUrl);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const attempts = [
      { maxSide: 1600, mime: 'image/webp', quality: 0.82 },
      { maxSide: 1600, mime: 'image/jpeg', quality: 0.8 },
      { maxSide: 1360, mime: 'image/jpeg', quality: 0.72 },
      { maxSide: 1120, mime: 'image/jpeg', quality: 0.62 },
      { maxSide: 900, mime: 'image/jpeg', quality: 0.54 },
    ];

    for (let i = 0; i < attempts.length; i++) {
      const a = attempts[i];
      const maxDim = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      const scale = maxDim > a.maxSide ? a.maxSide / maxDim : 1;
      canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (a.mime === 'image/jpeg') {
        ctx.fillStyle = '#EEEDE7';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const candidate = canvas.toDataURL(a.mime, a.quality);
      const actualMime =
        candidate.indexOf('data:image/webp') === 0 ? 'image/webp' : 'image/jpeg';
      if (candidate.length <= MAX_DATA_URL_LENGTH) {
        return { dataUrl: candidate, mimeType: actualMime };
      }
    }
    return { skipped: true, reason: 'image_too_large' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function dataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

function collectFsMediaIdsFromPortfolio(cfg, projs) {
  const ids = Object.create(null);
  function check(val) {
    if (isFsRef(val)) {
      const id = val.slice(5).trim();
      if (id) ids[id] = true;
    }
  }
  if (cfg) {
    if (cfg.hero) check(cfg.hero.image);
    if (cfg.about) check(cfg.about.profileImage);
    if (cfg.film) {
      check(cfg.film.posterUrl);
      check(cfg.film.videoUrl);
    }
    if (cfg.contact) check(cfg.contact.resumeUrl);
  }
  if (Array.isArray(projs)) {
    projs.forEach(function (p) {
      if (!p) return;
      check(p.coverImage);
      if (Array.isArray(p.gallery)) {
        p.gallery.forEach(function (plate) {
          if (!plate) return;
          check(plate.src);
          if (Array.isArray(plate.images)) {
            plate.images.forEach(check);
          }
        });
      }
    });
  }
  return Object.keys(ids);
}

async function fetchMediaById(mediaId) {
  if (!mediaId) return '';
  if (memoryMediaCache[mediaId]) return memoryMediaCache[mediaId];
  const safeId = sanitizeId(mediaId, 'media');
  try {
    const snap = await getDoc(doc(db, 'media', safeId));
    if (snap.exists()) {
      const data = snap.data();
      if (data && typeof data.dataUrl === 'string' && data.dataUrl) {
        memoryMediaCache[safeId] = data.dataUrl;
        return data.dataUrl;
      }
    }
    return '';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'media/' + safeId);
  }
}

async function loadPublishedPortfolio() {
  await ensureInit();
  let siteSnap;
  try {
    siteSnap = await getDoc(doc(db, 'portfolio', 'site'));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'portfolio/site');
  }
  if (!siteSnap || !siteSnap.exists()) {
    return null;
  }

  const siteData = siteSnap.data();
  const cfg = {
    site: siteData.site || {},
    hero: siteData.hero || {},
    worksSection: siteData.worksSection || {},
    about: siteData.about || {},
    film: siteData.film || {},
    contact: siteData.contact || {},
  };

  let projectsSnap;
  try {
    const q = query(collection(db, 'projects'), orderBy('sortIndex', 'asc'), limit(50));
    projectsSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }

  const loadedProjects = [];
  projectsSnap.forEach(function (d) {
    const raw = d.data();
    if (!raw || typeof raw !== 'object') return;
    loadedProjects.push({
      id: raw.id || d.id,
      number: raw.number || '',
      category: raw.category || '',
      categoryLabel: raw.categoryLabel || '',
      title: raw.title || '',
      subtitle: raw.subtitle || '',
      year: raw.year || '',
      coverImage: raw.coverImage || '',
      coverAlt: raw.coverAlt || '',
      coverOrientation: raw.coverOrientation || 'portrait',
      description: raw.description || '',
      details: raw.details || {},
      gallery: Array.isArray(raw.gallery) ? raw.gallery : [],
      hideCraftNotes: Boolean(raw.hideCraftNotes),
      sortIndex: typeof raw.sortIndex === 'number' ? raw.sortIndex : 0,
    });
  });

  // Preserve exact projectOrder from portfolio/site if present
  if (Array.isArray(siteData.projectOrder) && siteData.projectOrder.length) {
    const orderMap = Object.create(null);
    siteData.projectOrder.forEach(function (pid, idx) {
      orderMap[pid] = idx;
    });
    loadedProjects.sort(function (a, b) {
      const ia = Object.prototype.hasOwnProperty.call(orderMap, a.id) ? orderMap[a.id] : a.sortIndex;
      const ib = Object.prototype.hasOwnProperty.call(orderMap, b.id) ? orderMap[b.id] : b.sortIndex;
      return ia - ib;
    });
  }

  // Resolve all referenced fs:// media documents
  const mediaIds = collectFsMediaIdsFromPortfolio(cfg, loadedProjects);
  const mediaMap = Object.create(null);
  await Promise.all(
    mediaIds.map(async function (id) {
      const url = await fetchMediaById(id);
      if (url) mediaMap[id] = url;
    })
  );

  return {
    config: cfg,
    projects: loadedProjects,
    mediaMap: mediaMap,
  };
}

async function publishPortfolio(rawConfig, rawProjects, getLocalBlob, onProgress) {
  await ensureInit();
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  const uid = auth.currentUser.uid;
  const warnings = [];
  const uploadedRefMap = Object.create(null); // original ref -> fs://mediaId
  let uploadedCount = 0;

  const nextConfig = JSON.parse(JSON.stringify(rawConfig || {}));
  const nextProjects = JSON.parse(JSON.stringify(Array.isArray(rawProjects) ? rawProjects : []));

  function notify(msg) {
    if (typeof onProgress === 'function') onProgress(msg);
  }

  async function syncMediaRef(ref, hintKey) {
    if (!ref || typeof ref !== 'string') return '';
    if (isFsRef(ref)) return ref;
    if (!isIdbRef(ref) && !isDataRef(ref)) return ref;
    if (uploadedRefMap[ref]) return uploadedRefMap[ref];

    let blob = null;
    if (isIdbRef(ref)) {
      const key = ref.slice(6);
      blob = typeof getLocalBlob === 'function' ? await getLocalBlob(key) : null;
      if (!blob) {
        warnings.push('로컬 임시 파일(' + key + ')을 찾지 못했습니다.');
        return '';
      }
    } else if (isDataRef(ref)) {
      blob = await dataUrlToBlob(ref);
    }

    const compressed = await compressBlobForFirestore(blob);
    if (!compressed || compressed.skipped) {
      if (compressed && compressed.reason === 'video') {
        warnings.push('직접 올린 영상 파일은 용량 제한으로 모든 기기에 자동 동기화되지 않습니다. 외부 영상 URL 또는 assets/ 경로를 사용해 주세요.');
      } else if (compressed && compressed.reason === 'pdf_too_large') {
        warnings.push('이력서 PDF 파일이 커서(약 580KB 초과) 모든 기기에 자동 동기화되지 않습니다. URL 또는 assets/ 경로를 사용해 주세요.');
      } else {
        warnings.push('일부 파일이 용량 제한으로 업로드에서 제외되었습니다.');
      }
      return '';
    }

    const mediaId = sanitizeId(
      'm_' + (hintKey || 'asset') + '_' + Date.now().toString(36) + '_' + uploadedCount,
      'media'
    );
    const path = 'media/' + mediaId;
    notify('사진을 클라우드에 업로드하는 중... (' + (uploadedCount + 1) + ')');
    try {
      await setDoc(doc(db, 'media', mediaId), {
        id: mediaId,
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    memoryMediaCache[mediaId] = compressed.dataUrl;
    const fsRef = 'fs://' + mediaId;
    uploadedRefMap[ref] = fsRef;
    uploadedCount += 1;
    return fsRef;
  }

  // Sync config media
  if (nextConfig.hero && nextConfig.hero.image) {
    const res = await syncMediaRef(nextConfig.hero.image, 'hero');
    if (res) nextConfig.hero.image = res;
  }
  if (nextConfig.about && nextConfig.about.profileImage) {
    const res = await syncMediaRef(nextConfig.about.profileImage, 'about');
    if (res) nextConfig.about.profileImage = res;
  }
  if (nextConfig.film && nextConfig.film.posterUrl) {
    const res = await syncMediaRef(nextConfig.film.posterUrl, 'film_poster');
    if (res) nextConfig.film.posterUrl = res;
  }
  if (nextConfig.film && nextConfig.film.videoUrl) {
    const res = await syncMediaRef(nextConfig.film.videoUrl, 'film_video');
    if (res) nextConfig.film.videoUrl = res;
  }
  if (nextConfig.contact && nextConfig.contact.resumeUrl) {
    const res = await syncMediaRef(nextConfig.contact.resumeUrl, 'resume');
    if (res) nextConfig.contact.resumeUrl = res;
  }

  // Sync project covers & gallery frames (capped to 50 projects / 60 plates per rules)
  const limitedProjects = nextProjects.slice(0, 50);
  const activeProjectIds = [];

  for (let i = 0; i < limitedProjects.length; i++) {
    const proj = limitedProjects[i];
    const safeProjectId = sanitizeId(proj.id, 'work_' + (i + 1));
    proj.id = safeProjectId;
    activeProjectIds.push(safeProjectId);

    if (proj.coverImage) {
      const syncedCover = await syncMediaRef(proj.coverImage, safeProjectId + '_cover');
      if (syncedCover) proj.coverImage = syncedCover;
    }

    const gallery = Array.isArray(proj.gallery) ? proj.gallery.slice(0, 60) : [];
    for (let g = 0; g < gallery.length; g++) {
      const plate = gallery[g];
      if (!plate) continue;
      if (Array.isArray(plate.images) && plate.images.length) {
        const syncedImgs = [];
        for (let k = 0; k < plate.images.length; k++) {
          const synced = await syncMediaRef(plate.images[k], safeProjectId + '_p' + g + '_' + k);
          if (synced) syncedImgs.push(synced);
        }
        plate.images = syncedImgs;
        plate.src = syncedImgs.length ? syncedImgs[0] : '';
      } else if (plate.src) {
        const syncedSingle = await syncMediaRef(plate.src, safeProjectId + '_p' + g);
        plate.src = syncedSingle || '';
        plate.images = plate.src ? [plate.src] : [];
      }
    }

    notify('작품 정보를 저장하는 중... (' + (i + 1) + '/' + limitedProjects.length + ')');
    const payload = {
      id: safeProjectId,
      number: clampStr(proj.number, 20),
      category: clampStr(proj.category, 40),
      categoryLabel: clampStr(proj.categoryLabel, 60),
      title: clampStr(proj.title, 120),
      subtitle: clampStr(proj.subtitle, 240),
      year: clampStr(proj.year, 20),
      coverImage: clampStr(isIdbRef(proj.coverImage) ? '' : proj.coverImage, 2000),
      coverAlt: clampStr(proj.coverAlt, 300),
      coverOrientation: clampStr(proj.coverOrientation || 'portrait', 40),
      description: clampStr(proj.description, 4000),
      details: proj.details && typeof proj.details === 'object' ? proj.details : {},
      gallery: gallery.map(function (pl) {
        return {
          src: clampStr(isIdbRef(pl.src) ? '' : pl.src, 2000),
          images: Array.isArray(pl.images)
            ? pl.images.filter(function (u) {
                return !isIdbRef(u);
              })
            : [],
          frameMode: pl.frameMode === 'slide' ? 'slide' : 'grid',
          alt: clampStr(pl.alt, 300),
          orientation: clampStr(pl.orientation || 'portrait', 40),
          plateTitle: clampStr(pl.plateTitle, 200),
          caption: clampStr(pl.caption, 1000),
        };
      }),
      hideCraftNotes: Boolean(proj.hideCraftNotes),
      sortIndex: i,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'projects', safeProjectId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'projects/' + safeProjectId);
    }
  }

  // Delete removed projects from cloud
  try {
    const existingSnap = await getDocs(query(collection(db, 'projects'), limit(50)));
    const deletions = [];
    existingSnap.forEach(function (d) {
      if (activeProjectIds.indexOf(d.id) === -1) {
        deletions.push(deleteDoc(doc(db, 'projects', d.id)));
      }
    });
    if (deletions.length) await Promise.all(deletions);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }

  // Strip any unsynced idb:// refs from the cloud site doc so other browsers never get dead refs
  function cleanCloudRef(val) {
    return isIdbRef(val) ? '' : val || '';
  }

  const sitePayload = {
    site: nextConfig.site && typeof nextConfig.site === 'object' ? nextConfig.site : {},
    hero: Object.assign({}, nextConfig.hero || {}, {
      image: cleanCloudRef(nextConfig.hero && nextConfig.hero.image),
    }),
    worksSection:
      nextConfig.worksSection && typeof nextConfig.worksSection === 'object'
        ? nextConfig.worksSection
        : {},
    about: Object.assign({}, nextConfig.about || {}, {
      profileImage: cleanCloudRef(nextConfig.about && nextConfig.about.profileImage),
    }),
    film: Object.assign({}, nextConfig.film || {}, {
      posterUrl: cleanCloudRef(nextConfig.film && nextConfig.film.posterUrl),
      videoUrl: cleanCloudRef(nextConfig.film && nextConfig.film.videoUrl),
    }),
    contact: Object.assign({}, nextConfig.contact || {}, {
      resumeUrl: cleanCloudRef(nextConfig.contact && nextConfig.contact.resumeUrl),
    }),
    projectOrder: activeProjectIds,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  notify('전체 사이트 설정을 반영하는 중...');
  try {
    await setDoc(doc(db, 'portfolio', 'site'), sitePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'portfolio/site');
  }

  // Deduplicate warnings
  const uniqueWarnings = warnings.filter(function (w, idx) {
    return warnings.indexOf(w) === idx;
  });

  return {
    config: nextConfig,
    projects: limitedProjects,
    mediaMap: Object.assign({}, memoryMediaCache),
    uploadedCount: uploadedCount,
    warnings: uniqueWarnings,
  };
}

async function resetPublishedPortfolio() {
  await ensureInit();
  if (!auth.currentUser) {
    throw new Error('AUTH_REQUIRED');
  }
  try {
    const existingSnap = await getDocs(query(collection(db, 'projects'), limit(50)));
    const deletes = [];
    existingSnap.forEach(function (d) {
      deletes.push(deleteDoc(doc(db, 'projects', d.id)));
    });
    await Promise.all(deletes);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'projects');
  }
  try {
    await deleteDoc(doc(db, 'portfolio', 'site'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'portfolio/site');
  }
}

window.PortfolioCloud = {
  init: ensureInit,
  onAuthChange: function (cb) {
    authListeners.push(cb);
    if (auth) cb(currentUser);
  },
  getCurrentUser: function () {
    return getUserSummary(currentUser);
  },
  signIn: async function () {
    await ensureInit();
    const result = await signInWithPopup(auth, googleProvider);
    currentUser = result.user;
    return getUserSummary(result.user);
  },
  signOut: async function () {
    await ensureInit();
    await signOut(auth);
    currentUser = null;
  },
  loadPublishedPortfolio: loadPublishedPortfolio,
  publishPortfolio: publishPortfolio,
  resetPublishedPortfolio: resetPublishedPortfolio,
  getCachedMedia: function (mediaId) {
    return memoryMediaCache[mediaId] || '';
  },
  isFsRef: isFsRef,
};

// Kick off background initialization early
ensureInit().catch(function () {
  // Handled gracefully when offline or missing config
});
