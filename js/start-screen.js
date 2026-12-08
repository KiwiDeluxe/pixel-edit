// Başlangıç ekranı: son projeler listesi.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* --- BAŞLANGIÇ EKRANI (son projeler) --- */

// "3 hours ago" gibi okunur zaman
const timeAgo = (iso) => {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const unit = units.find(([, size]) => seconds >= size);
  if (!unit) {
    return 'just now';
  }
  const count = Math.floor(seconds / unit[1]);
  return `${count} ${unit[0]}${count > 1 ? 's' : ''} ago`;
};

const renderRecentList = (projects) => {
  const list = document.querySelector('#recentList');
  list.innerHTML = '';

  if (!projects.length) {
    list.innerHTML = '<p class="recent-empty">No projects yet.<br>Start a new one!</p>';
    return;
  }

  projects.forEach((project) => {
    const item = document.createElement('div');
    item.classList.add('recent-item');
    item.classList.toggle('missing', !project.exists);
    item.innerHTML = `
      <div class="recent-icon"></div>
      <div class="recent-info">
        <div class="recent-name"></div>
        <div class="recent-meta"></div>
        <div class="recent-path"></div>
      </div>
      <button class="btn btn-small recent-remove" title="Remove from list">X</button>
    `;
    // dosya adları kullanıcıdan geldiği için textContent ile yaz (HTML olarak yorumlanmasın)
    item.querySelector('.recent-name').textContent = project.name;
    item.querySelector('.recent-meta').textContent = project.exists
      ? `${project.video || 'video'}  ·  ${timeAgo(project.openedAt)}`
      : 'MISSING - moved or deleted';
    item.querySelector('.recent-path').textContent = project.path;

    item.addEventListener('click', () => {
      if (project.exists) {
        openProject(project.path);
      }
    });
    item.querySelector('.recent-remove').addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.pixelEdit.removeRecentProject(project.path);
      refreshStartScreen();
    });
    list.appendChild(item);
  });
};

const refreshStartScreen = async () => {
  renderRecentList(await window.pixelEdit.getRecentProjects());
  // çökme kurtarma: kaydedilmemiş iş kaldıysa göster
  const autosave = await window.pixelEdit.getAutosave();
  document.querySelector('#recoverBox').hidden = !autosave;
  if (autosave) {
    document.querySelector('#recoverInfo').textContent = `${autosave.name}  ·  ${timeAgo(autosave.savedAt)}`;
  }
};

const showStartScreen = async () => {
  await refreshStartScreen();
  document.querySelector('#startScreen').hidden = false;
};

const hideStartScreen = () => {
  document.querySelector('#startScreen').hidden = true;
};

const initStartScreen = () => {
  if (!window.pixelEdit) {
    return;
  }
  document.querySelector('#startClose').addEventListener('click', hideStartScreen);
  document.querySelector('#startOpen').addEventListener('click', () => openProject());
  document.querySelector('#recoverBtn').addEventListener('click', () => openProject(null, { recover: true }));
  document.querySelector('#recoverDismiss').addEventListener('click', async () => {
    if (!confirm('Throw away the unsaved work? This cannot be undone.')) return;
    await window.pixelEdit.clearAutosave();
    refreshStartScreen();
  });
  document.querySelector('#startNew').addEventListener('click', () => {
    // yeni proje = temiz sayfa + video import
    if (newProject()) {
      hideStartScreen();
      document.querySelector('#videoInput').click();
    }
  });
  // video seçilince başlangıç ekranı kapansın
  document.querySelector('#videoInput').addEventListener('change', hideStartScreen);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideStartScreen();
  });

  showStartScreen(); // uygulama açılınca
};
