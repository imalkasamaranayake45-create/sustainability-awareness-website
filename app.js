(() => {
  const nav = document.querySelector('.nav');
  const toggle = document.querySelector('.nav-toggle');
  const links = document.querySelector('.nav-links');
  if (toggle && links) {
    toggle.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
    });
  }
  if (nav) {
    const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
    addEventListener('scroll', onScroll, {passive:true}); onScroll();
  }
  const progress = document.querySelector('.progress');
  if (progress) addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.width = `${max > 0 ? scrollY / max * 100 : 0}%`;
  }, {passive:true});
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
  }), {threshold:.12});
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

  document.querySelectorAll('.impact-head').forEach(button => button.addEventListener('click', () => {
    const row = button.closest('.impact-row');
    const open = row.classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
  }));

  const active = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a').forEach(a => {
    if (a.getAttribute('href') === active) a.classList.add('active');
  });

  const DB_NAME = 'cost-of-convenience-media';
  const DB_STORE = 'videos';
  let editingId = null;
  let replacementVideoBlob = null;
  let replacementThumbnailBlob = null;
  const objectUrls = new Map();

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbGetAll() {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbPut(video) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).put(video);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function dbDelete(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, 'readwrite').objectStore(DB_STORE).delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  function formatSize(bytes) {
    if (!bytes) return '0 KB';
    return bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return 'Duration unavailable';
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60);
    return `${minutes}:${String(remaining).padStart(2, '0')}`;
  }

  function escapeHtml(value) {
    const element = document.createElement('div');
    element.textContent = value || '';
    return element.innerHTML;
  }

  function getObjectUrl(key, blob) {
    if (!blob) return '';
    if (!objectUrls.has(key)) objectUrls.set(key, URL.createObjectURL(blob));
    return objectUrls.get(key);
  }

  function setProgress(value, label) {
    const bar = document.querySelector('#upload-progress-bar');
    const text = document.querySelector('#upload-progress-label');
    if (bar) bar.style.width = `${value}%`;
    if (text) text.textContent = label;
  }

  function readVideoMetadata(blob) {
    return new Promise(resolve => {
      const url = URL.createObjectURL(blob);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        const result = { duration: formatDuration(video.duration) };
        URL.revokeObjectURL(url);
        resolve(result);
      };
      video.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ duration: 'Duration unavailable' });
      };
      video.src = url;
    });
  }

  const manager = document.querySelector('[data-video-manager]');
  if (manager) {
    const dialog = document.querySelector('#video-editor');
    const form = document.querySelector('#video-form');
    const list = document.querySelector('#video-list');
    const gallery = document.querySelector('#public-video-grid');
    const search = document.querySelector('#video-search');
    const statusFilter = document.querySelector('#status-filter');
    const status = document.querySelector('#upload-status');

    const titleInput = document.querySelector('#video-title');
    const descriptionInput = document.querySelector('#video-description');
    const categoryInput = document.querySelector('#video-category');
    const tagsInput = document.querySelector('#video-tags');
    const statusInput = document.querySelector('#video-status');
    const featuredInput = document.querySelector('#video-featured');
    const videoInput = document.querySelector('#video-file');
    const thumbnailInput = document.querySelector('#video-thumbnail');
    const videoPreview = document.querySelector('#video-preview');
    const thumbnailPreview = document.querySelector('#thumbnail-preview');

    function resetForm() {
      editingId = null;
      replacementVideoBlob = null;
      replacementThumbnailBlob = null;
      form.reset();
      document.querySelector('#video-editor-title').textContent = 'Add New Video';
      document.querySelector('#video-file-name').textContent = 'Choose MP4 or WebM';
      document.querySelector('#thumbnail-name').textContent = 'Choose JPG, PNG or WebP';
      videoPreview.removeAttribute('src');
      videoPreview.load();
      thumbnailPreview.removeAttribute('src');
      thumbnailPreview.classList.remove('visible');
      status.textContent = '';
      setProgress(0, 'Ready');
    }

    function openEditor(item = null) {
      resetForm();
      if (item) {
        editingId = item.id;
        document.querySelector('#video-editor-title').textContent = 'Edit Video';
        titleInput.value = item.title || '';
        descriptionInput.value = item.description || '';
        categoryInput.value = item.category || '';
        tagsInput.value = (item.tags || []).join(', ');
        statusInput.value = item.status || 'draft';
        featuredInput.checked = Boolean(item.featured);
        document.querySelector('#video-file-name').textContent = item.videoName || 'Existing video file';
        document.querySelector('#thumbnail-name').textContent = item.thumbnailName || 'Existing or generated thumbnail';
        if (item.video) {
          videoPreview.src = getObjectUrl(`video-${item.id}`, item.video);
          videoPreview.load();
        }
        if (item.thumbnail) {
          thumbnailPreview.src = getObjectUrl(`thumb-${item.id}`, item.thumbnail);
          thumbnailPreview.classList.add('visible');
        }
      }
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }

    function closeEditor() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      resetForm();
    }

    document.querySelector('#open-video-form').addEventListener('click', () => openEditor());
    document.querySelector('#close-video-form').addEventListener('click', closeEditor);
    document.querySelector('#cancel-video-form').addEventListener('click', closeEditor);

    videoInput.addEventListener('change', () => {
      const file = videoInput.files[0];
      if (!file) return;
      if (!['video/mp4', 'video/webm'].includes(file.type)) {
        status.textContent = 'Please select a valid MP4 or WebM video.';
        videoInput.value = '';
        return;
      }
      if (file.size > 2 * 1024 * 1024 * 1024) {
        status.textContent = 'Video files must be 2 GB or smaller.';
        videoInput.value = '';
        return;
      }
      replacementVideoBlob = file;
      document.querySelector('#video-file-name').textContent = `${file.name} · ${formatSize(file.size)}`;
      videoPreview.src = URL.createObjectURL(file);
      videoPreview.load();
      status.textContent = 'Video selected and ready to save.';
    });

    thumbnailInput.addEventListener('change', () => {
      const file = thumbnailInput.files[0];
      if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        status.textContent = 'Please choose JPG, PNG or WebP for the thumbnail.';
        thumbnailInput.value = '';
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        status.textContent = 'Thumbnail files must be 10 MB or smaller.';
        thumbnailInput.value = '';
        return;
      }
      replacementThumbnailBlob = file;
      document.querySelector('#thumbnail-name').textContent = `${file.name} · ${formatSize(file.size)}`;
      thumbnailPreview.src = URL.createObjectURL(file);
      thumbnailPreview.classList.add('visible');
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        status.textContent = 'A video title is required.';
        titleInput.focus();
        return;
      }
      const existing = editingId ? (await dbGetAll()).find(item => item.id === editingId) : null;
      if (!editingId && !replacementVideoBlob) {
        status.textContent = 'Choose a video file before saving.';
        return;
      }

      setProgress(20, 'Preparing video...');
      const videoBlob = replacementVideoBlob || existing.video;
      const thumbnailBlob = replacementThumbnailBlob || existing.thumbnail || null;
      const metadata = replacementVideoBlob ? await readVideoMetadata(replacementVideoBlob) : { duration: existing?.duration || 'Duration unavailable' };
      setProgress(65, 'Saving to browser database...');

      if (featuredInput.checked) {
        const all = await dbGetAll();
        await Promise.all(all.filter(item => item.featured && item.id !== editingId).map(item => dbPut({ ...item, featured: false })));
      }

      const now = new Date().toISOString();
      const item = {
        id: editingId || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
        title,
        description: descriptionInput.value.trim(),
        category: categoryInput.value.trim(),
        tags: tagsInput.value.split(',').map(tag => tag.trim()).filter(Boolean),
        status: statusInput.value,
        featured: featuredInput.checked,
        video: videoBlob,
        videoName: replacementVideoBlob?.name || existing?.videoName || 'Uploaded video',
        thumbnail: thumbnailBlob,
        thumbnailName: replacementThumbnailBlob?.name || existing?.thumbnailName || '',
        size: videoBlob?.size || 0,
        type: videoBlob?.type || 'video/mp4',
        duration: metadata.duration,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };

      try {
        await dbPut(item);
        setProgress(100, 'Saved successfully');
        status.textContent = item.status === 'published' ? 'Video published successfully.' : 'Video saved as a draft.';
        await refreshLibrary();
        setTimeout(closeEditor, 450);
      } catch (error) {
        setProgress(0, 'Save failed');
        status.textContent = `Unable to save: ${error.message || 'Browser storage error.'}`;
      }
    });

    async function renderLibrary() {
      const items = await dbGetAll();
      items.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      const query = (search.value || '').trim().toLowerCase();
      const filter = statusFilter.value;
      const filtered = items.filter(item => {
        const matchesSearch = !query || [item.title, item.category, ...(item.tags || [])].join(' ').toLowerCase().includes(query);
        const matchesStatus = filter === 'all' || item.status === filter;
        return matchesSearch && matchesStatus;
      });

      list.innerHTML = '';
      if (!filtered.length) {
        list.innerHTML = '<p class="muted empty-state">No videos match this view.</p>'; 
      } else {
        filtered.forEach(item => {
          const article = document.createElement('article');
          article.className = 'video-item';
          const thumbUrl = item.thumbnail ? getObjectUrl(`thumb-${item.id}`, item.thumbnail) : '';
          article.innerHTML = `<div class="video-thumb"><img ${thumbUrl ? `src="${thumbUrl}"` : ''} alt="${escapeHtml(item.title)} thumbnail"><span class="duration-pill">${escapeHtml(item.duration)}</span></div>
            <div class="video-item-info"><div class="video-item-heading"><h3>${escapeHtml(item.title)}</h3><span class="status-badge ${item.status}">${item.status === 'published' ? 'Published' : 'Draft'}</span></div><p>${escapeHtml(item.description || 'No description')}</p><p class="video-meta">${escapeHtml(item.category || 'Uncategorized')} · ${(item.tags || []).map(escapeHtml).join(', ') || 'No tags'} · ${formatSize(item.size)}</p></div>
            <div class="video-actions"><button class="${item.featured ? 'featured' : ''}" data-feature="${item.id}">${item.featured ? 'Featured' : 'Set featured'}</button><button data-preview="${item.id}">Preview</button><button data-edit="${item.id}">Edit</button><button class="delete-action" data-delete="${item.id}">Delete</button></div>`;
          list.appendChild(article);
        });
      }

      renderGallery(items);
      refreshFeaturedPlayer(items);
    }

    function renderGallery(items) {
      const published = items.filter(item => item.status === 'published').sort((a, b) => Number(b.featured) - Number(a.featured) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      gallery.innerHTML = '';
      if (!published.length) {
        gallery.innerHTML = '<p class="muted empty-state">No published videos yet.</p>'; 
        return;
      }
      published.forEach(item => {
        const card = document.createElement('article');
        card.className = 'video-gallery-card reveal visible';
        const thumbUrl = item.thumbnail ? getObjectUrl(`thumb-${item.id}`, item.thumbnail) : getObjectUrl(`video-${item.id}`, item.video);
        card.innerHTML = `<button class="gallery-play" data-gallery-play="${item.id}" aria-label="Play ${escapeHtml(item.title)}"><div class="gallery-thumb"><img src="${thumbUrl}" alt="${escapeHtml(item.title)}"><span class="gallery-play-icon">▶</span><span class="duration-pill">${escapeHtml(item.duration)}</span></div><div class="gallery-card-content"><span class="number">${escapeHtml(item.category || 'Documentary')}</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.description || 'Sustainability documentary video.')}</p></div></button>`;
        gallery.appendChild(card);
      });
    }

    function refreshFeaturedPlayer(items) {
      const featured = items.find(item => item.featured && item.status === 'published') || items.find(item => item.status === 'published');
      const video = document.querySelector('#documentary-video');
      const placeholder = document.querySelector('#video-placeholder');
      if (!video || !featured) return;
      if (placeholder) placeholder.remove();
      video.src = getObjectUrl(`video-${featured.id}`, featured.video);
      video.poster = featured.thumbnail ? getObjectUrl(`thumb-${featured.id}`, featured.thumbnail) : '';
      video.load();
      document.querySelector('#player-title').textContent = featured.title;
      document.querySelector('#player-description').textContent = `${featured.description || 'Sustainability documentary'} · ${featured.duration}`;
      document.querySelector('#player-status').textContent = featured.featured ? 'Featured · Published' : 'Published';
    }

    async function refreshLibrary() { await renderLibrary(); }

    list.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      const items = await dbGetAll();
      if (button.dataset.edit) {
        openEditor(items.find(item => item.id === button.dataset.edit));
      } else if (button.dataset.preview) {
        const item = items.find(video => video.id === button.dataset.preview);
        if (item?.video) {
          const video = document.querySelector('#documentary-video');
          const playerShell = document.querySelector('[data-documentary-player]');
          document.querySelector('#video-placeholder')?.remove();
          video.src = getObjectUrl(`video-${item.id}`, item.video);
          video.poster = item.thumbnail ? getObjectUrl(`thumb-${item.id}`, item.thumbnail) : '';
          video.load();
          document.querySelector('#player-title').textContent = item.title;
          document.querySelector('#player-description').textContent = `${item.description || 'Video preview'} · ${item.duration}`;
          document.querySelector('#player-status').textContent = item.status === 'published' ? 'Published' : 'Draft preview';
          playerShell.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => video.play().catch(() => {}), 250);
        }
      } else if (button.dataset.feature) {
        const selected = items.find(item => item.id === button.dataset.feature);
        if (selected) {
          await Promise.all(items.map(item => dbPut({ ...item, featured: item.id === selected.id })));
          await refreshLibrary();
        }
      } else if (button.dataset.delete) {
        const item = items.find(video => video.id === button.dataset.delete);
        if (item && confirm(`Delete “${item.title}”? This cannot be undone.`)) {
          await dbDelete(item.id);
          await refreshLibrary();
        }
      }
    });

    gallery.addEventListener('click', async event => {
      const button = event.target.closest('[data-gallery-play]');
      if (!button) return;
      const item = (await dbGetAll()).find(video => video.id === button.dataset.galleryPlay);
      if (!item) return;
      const video = document.querySelector('#documentary-video');
      document.querySelector('#video-placeholder')?.remove();
      video.src = getObjectUrl(`video-${item.id}`, item.video);
      video.poster = item.thumbnail ? getObjectUrl(`thumb-${item.id}`, item.thumbnail) : '';
      document.querySelector('#player-title').textContent = item.title;
      document.querySelector('#player-description').textContent = `${item.description || 'Sustainability documentary'} · ${item.duration}`;
      document.querySelector('#player-status').textContent = 'Published';
      document.querySelector('[data-documentary-player]').scrollIntoView({ behavior: 'smooth', block: 'center' });
      video.load();
      setTimeout(() => video.play().catch(() => {}), 300);
    });

    search.addEventListener('input', renderLibrary);
    statusFilter.addEventListener('change', renderLibrary);
    refreshLibrary();
  }

  addEventListener('beforeunload', () => objectUrls.forEach(url => URL.revokeObjectURL(url)));

  const publicVideo = document.querySelector('#documentary-video');
  if (publicVideo) {
    const playButton = document.querySelector('#custom-play');
    const progress = document.querySelector('#custom-progress');
    const time = document.querySelector('#custom-time');
    const muteButton = document.querySelector('#custom-mute');
    const volume = document.querySelector('#custom-volume');
    const speed = document.querySelector('#custom-speed');
    const fullscreen = document.querySelector('#custom-fullscreen');

    const formatTime = seconds => {
      if (!Number.isFinite(seconds)) return '0:00';
      const minutes = Math.floor(seconds / 60);
      const remaining = Math.floor(seconds % 60);
      return `${minutes}:${String(remaining).padStart(2, '0')}`;
    };

    playButton?.addEventListener('click', () => {
      if (publicVideo.paused) publicVideo.play().catch(() => {});
      else publicVideo.pause();
    });

    publicVideo.addEventListener('play', () => { if (playButton) playButton.textContent = 'Ⅱ'; });
    publicVideo.addEventListener('pause', () => { if (playButton) playButton.textContent = '▶'; });
    publicVideo.addEventListener('ended', () => { if (playButton) playButton.textContent = '▶'; });

    progress?.addEventListener('input', () => {
      if (Number.isFinite(publicVideo.duration)) publicVideo.currentTime = (Number(progress.value) / 1000) * publicVideo.duration;
    });

    publicVideo.addEventListener('timeupdate', () => {
      if (Number.isFinite(publicVideo.duration)) progress.value = String(Math.round((publicVideo.currentTime / publicVideo.duration) * 1000));
      if (time) time.textContent = `${formatTime(publicVideo.currentTime)} / ${formatTime(publicVideo.duration)}`;
    });

    publicVideo.addEventListener('loadedmetadata', () => {
      if (time) time.textContent = `0:00 / ${formatTime(publicVideo.duration)}`;
    });

    volume?.addEventListener('input', () => {
      publicVideo.volume = Number(volume.value);
      publicVideo.muted = Number(volume.value) === 0;
      if (muteButton) muteButton.textContent = publicVideo.muted ? '🔇' : '🔊';
    });

    muteButton?.addEventListener('click', () => {
      publicVideo.muted = !publicVideo.muted;
      muteButton.textContent = publicVideo.muted ? '🔇' : '🔊';
      muteButton.setAttribute('aria-label', publicVideo.muted ? 'Unmute video' : 'Mute video');
      if (!publicVideo.muted && volume) {
        if (Number(volume.value) === 0) volume.value = '1';
        publicVideo.volume = Number(volume.value);
      }
    });

    publicVideo.addEventListener('volumechange', () => {
      if (muteButton) muteButton.textContent = publicVideo.muted ? '🔇' : '🔊';
      if (volume && !publicVideo.muted) volume.value = String(publicVideo.volume);
    });

    speed?.addEventListener('change', () => { publicVideo.playbackRate = Number(speed.value); });

    fullscreen?.addEventListener('click', () => {
      const frame = document.querySelector('[data-documentary-player] .video-frame');
      if (document.fullscreenElement) document.exitFullscreen();
      else if (frame?.requestFullscreen) frame.requestFullscreen();
      else if (publicVideo.webkitEnterFullscreen) publicVideo.webkitEnterFullscreen();
    });
  }
})();
