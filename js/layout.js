// Panel düzeni: kenardan boyutlandırma ve başlıktan sürükleyip yer değiştirme.
// (Tüm js/ dosyaları aynı global alanı paylaşır; sırası index.html'de.)

/* ---------- LAYOUT (PANEL RESIZE) ---------- */

const defaultLayout = {
  '--left-w': 260,
  '--right-w': 280,
  '--bottom-h': 300
};

const PREVIEW_MIN_W = 320;
const PREVIEW_MIN_H = 200;

const loadLayout = () => {
  const saved = localStorage.getItem('pixelEditLayout');
  if (saved) {
    return { ...defaultLayout, ...JSON.parse(saved) };
  }
  return { ...defaultLayout };
};

const saveLayout = (layout) => {
  localStorage.setItem('pixelEditLayout', JSON.stringify(layout));
};

// Her panelin alabileceği en küçük / en büyük boyut.
// En büyük boyut, ortadaki PREVIEW'a yer kalacak şekilde pencereye göre hesaplanır.
const getLimits = (cssVar, layout) => {
  const W = window.innerWidth;
  const H = window.innerHeight;

  if (cssVar === '--left-w') {
    return { min: 160, max: W - layout['--right-w'] - PREVIEW_MIN_W - 40 };
  }
  if (cssVar === '--right-w') {
    return { min: 200, max: W - layout['--left-w'] - PREVIEW_MIN_W - 40 };
  }
  return { min: 120, max: H - 52 - 20 - PREVIEW_MIN_H - 40 };
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const applyLayout = (layout) => {
  Object.keys(layout).forEach((cssVar) => {
    document.documentElement.style.setProperty(cssVar, layout[cssVar] + 'px');
  });
};

// VIEW > Reset Panel Layout bunları çağırır (init fonksiyonları içinde doldurulur)
let resetPanelSizes = () => {};
let resetPanelOrder = () => {};

const initResize = () => {
  const layout = loadLayout();
  applyLayout(layout);
  resetPanelSizes = () => {
    Object.assign(layout, defaultLayout);
    applyLayout(layout);
    saveLayout(layout);
  };

  document.querySelectorAll('.resizer').forEach((handle) => {
    const cssVar = handle.dataset.var;
    const isRow = cssVar === '--bottom-h';

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startSize = layout[cssVar];

      handle.classList.add('dragging');

      const onMove = (moveEvent) => {
        // body class'ını ancak mouse gerçekten hareket edince ekle,
        // yoksa çift tıklama tutamaca ulaşmıyor
        document.body.classList.add(isRow ? 'resizing-row' : 'resizing-col');

        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;

        // sol panel sağa çekince büyür, sağ panel ve timeline ters yönde büyür
        let newSize = startSize + dx;
        if (cssVar === '--right-w') newSize = startSize - dx;
        if (cssVar === '--bottom-h') newSize = startSize - dy;

        const { min, max } = getLimits(cssVar, layout);
        layout[cssVar] = Math.round(clamp(newSize, min, max));
        applyLayout(layout);
      };

      const onUp = () => {
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-row', 'resizing-col');
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (layout[cssVar] !== startSize) {
          saveLayout(layout);
          setStatus('LAYOUT SAVED');
        }
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    handle.addEventListener('dblclick', () => {
      layout[cssVar] = defaultLayout[cssVar];
      applyLayout(layout);
      saveLayout(layout);
      setStatus('PANEL SIZE RESET');
    });
  });

  // Pencere küçülünce paneller sığmazsa sınırlara geri çek
  window.addEventListener('resize', () => {
    Object.keys(layout).forEach((cssVar) => {
      const { min, max } = getLimits(cssVar, layout);
      layout[cssVar] = clamp(layout[cssVar], min, Math.max(min, max));
    });
    applyLayout(layout);
  });
};

/* ---------- LAYOUT (PANEL MOVE) ---------- */

// Hangi slotta hangi panel var: [sol, orta, sağ]
const SLOTS = ['left', 'center', 'right'];
const defaultPanelOrder = ['media', 'preview', 'props'];
const DRAG_THRESHOLD = 5;

const loadPanelOrder = () => {
  const saved = JSON.parse(localStorage.getItem('pixelEditPanels') || 'null');
  // Bozuk/eksik kayıt varsa varsayılana dön
  const valid = saved && saved.length === 3 &&
    defaultPanelOrder.every((name) => saved.includes(name));
  return valid ? saved : [...defaultPanelOrder];
};

const applyPanelOrder = (order) => {
  order.forEach((name, i) => {
    document.querySelector(`[data-panel="${name}"]`).style.gridArea = SLOTS[i];
  });
};

const initPanels = () => {
  let order = loadPanelOrder();
  applyPanelOrder(order);
  resetPanelOrder = () => {
    order = [...defaultPanelOrder];
    applyPanelOrder(order);
    localStorage.removeItem('pixelEditPanels');
  };

  document.querySelectorAll('[data-panel]').forEach((panel) => {
    const header = panel.querySelector('.panel-header');

    header.addEventListener('mousedown', (e) => {
      // Başlıktaki buton/etiketlere tıklayınca sürükleme başlamasın
      if (e.button !== 0 || e.target.closest('button, label, input')) {
        return;
      }
      e.preventDefault();

      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let target = null;
      let ghost = null;

      const clearTarget = () => {
        if (target) target.classList.remove('drop-target');
        target = null;
      };

      const onMove = (moveEvent) => {
        // Küçük titremeleri sürükleme sayma
        if (!dragging) {
          const moved = Math.abs(moveEvent.clientX - startX) + Math.abs(moveEvent.clientY - startY);
          if (moved < DRAG_THRESHOLD) return;
          dragging = true;
          panel.classList.add('drag-source');
          document.body.classList.add('moving-panel');
          ghost = document.createElement('div');
          ghost.classList.add('drag-ghost');
          ghost.textContent = panel.querySelector('h2').textContent;
          document.body.appendChild(ghost);
        }

        ghost.style.left = moveEvent.clientX + 12 + 'px';
        ghost.style.top = moveEvent.clientY + 12 + 'px';

        // Mouse'un altındaki paneli bul
        const under = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
        const hovered = under ? under.closest('[data-panel]') : null;
        const newTarget = hovered && hovered !== panel ? hovered : null;

        if (newTarget !== target) {
          clearTarget();
          target = newTarget;
          if (target) target.classList.add('drop-target');
        }
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (!dragging) return;

        panel.classList.remove('drag-source');
        document.body.classList.remove('moving-panel');
        ghost.remove();

        if (target) {
          // İki panelin slotlarını takas et
          const a = order.indexOf(panel.dataset.panel);
          const b = order.indexOf(target.dataset.panel);
          [order[a], order[b]] = [order[b], order[a]];
          applyPanelOrder(order);
          localStorage.setItem('pixelEditPanels', JSON.stringify(order));
          setStatus('SWAPPED: ' + panel.querySelector('h2').textContent +
            ' <> ' + target.querySelector('h2').textContent);
        }
        clearTarget();
      };

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Başlığa çift tıklayınca tüm panel yerleşimini sıfırla
    header.addEventListener('dblclick', (e) => {
      if (e.target.closest('button, label, input')) return;
      order = [...defaultPanelOrder];
      applyPanelOrder(order);
      localStorage.removeItem('pixelEditPanels');
      setStatus('PANEL LAYOUT RESET');
    });
  });
};
