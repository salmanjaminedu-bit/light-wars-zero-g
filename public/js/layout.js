// Free Fire–style Custom HUD Drag-and-Drop & Scale Layout Manager.
// Allows dragging and resizing every button with your finger and saves positions to localStorage.

const LAYOUT_KEY = 'lw_ar_hud_layout_v1';

// Default ergonomic Free Fire layout (percentages of viewport width/height, zero overlap on portrait!)
export const DEFAULT_LAYOUT = {
  fire: { x: 83, y: 69, scale: 1.02 },
  scope: { x: 14, y: 60, scale: 1.0 },
  reload: { x: 14, y: 73, scale: 0.96 },
  shield: { x: 14, y: 85, scale: 0.92 },
  weapons: { x: 50, y: 84, scale: 0.88 },
  score: { x: 50, y: 5, scale: 0.92 },
  vitals: { x: 50, y: 94, scale: 0.92 },
};

function cloneLayout(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export class HudLayoutManager {
  constructor({ onEditModeChange } = {}) {
    this.onEditModeChange = onEditModeChange || (() => {});
    this.editing = false;
    this.selectedId = 'fire';
    this.layout = this.load();
    this.dragState = null;

    this.toolbar = document.getElementById('hudEditBar');
    this.sizeSlider = document.getElementById('hudSizeSlider');
    this.sizeLabel = document.getElementById('hudSizeLabel');
    this.selectedLabel = document.getElementById('hudSelectedLabel');
    this.doneBtn = document.getElementById('hudEditDoneBtn');
    this.resetBtn = document.getElementById('hudEditResetBtn');

    this.items = Array.from(document.querySelectorAll('[data-hud-id]'));
    this.bindEvents();
    this.applyAll();
  }

  load() {
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (!raw) return cloneLayout(DEFAULT_LAYOUT);
      const parsed = JSON.parse(raw);
      const merged = cloneLayout(DEFAULT_LAYOUT);
      for (const key of Object.keys(DEFAULT_LAYOUT)) {
        if (parsed[key] && Number.isFinite(parsed[key].x) && Number.isFinite(parsed[key].y)) {
          merged[key] = {
            x: Math.max(6, Math.min(94, parsed[key].x)),
            y: Math.max(4, Math.min(96, parsed[key].y)),
            scale: Math.max(0.65, Math.min(1.5, parsed[key].scale || 1)),
          };
        }
      }
      return merged;
    } catch {
      return cloneLayout(DEFAULT_LAYOUT);
    }
  }

  save() {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(this.layout));
    } catch {
      // Ignore storage quota errors
    }
  }

  applyAll() {
    for (const el of this.items) {
      const id = el.dataset.hudId;
      const cfg = this.layout[id];
      if (!cfg) continue;
      el.style.left = `${cfg.x}%`;
      el.style.top = `${cfg.y}%`;
      el.style.transform = `translate(-50%, -50%) scale(${cfg.scale.toFixed(2)})`;
      el.classList.toggle('hud-selected', this.editing && id === this.selectedId);
    }
    this.syncSlider();
  }

  syncSlider() {
    const cfg = this.layout[this.selectedId];
    if (!cfg || !this.sizeSlider) return;
    this.sizeSlider.value = String(Math.round(cfg.scale * 100));
    if (this.sizeLabel) this.sizeLabel.textContent = `${Math.round(cfg.scale * 100)}%`;
    if (this.selectedLabel) this.selectedLabel.textContent = this.selectedId.toUpperCase();
  }

  setEditMode(enabled) {
    this.editing = Boolean(enabled);
    document.body.classList.toggle('hud-editing', this.editing);
    this.toolbar?.classList.toggle('hidden', !this.editing);
    this.applyAll();
    this.onEditModeChange(this.editing);
  }

  reset() {
    this.layout = cloneLayout(DEFAULT_LAYOUT);
    this.save();
    this.applyAll();
  }

  bindEvents() {
    this.doneBtn?.addEventListener('click', () => {
      this.save();
      this.setEditMode(false);
    });

    this.resetBtn?.addEventListener('click', () => this.reset());

    this.sizeSlider?.addEventListener('input', () => {
      const cfg = this.layout[this.selectedId];
      if (!cfg) return;
      cfg.scale = Math.max(0.65, Math.min(1.5, Number(this.sizeSlider.value) / 100));
      this.applyAll();
    });

    for (const el of this.items) {
      el.addEventListener('pointerdown', (e) => {
        if (!this.editing) return;
        e.preventDefault();
        e.stopPropagation();
        const id = el.dataset.hudId;
        this.selectedId = id;
        this.dragState = {
          id,
          el,
          startX: e.clientX,
          startY: e.clientY,
          origX: this.layout[id].x,
          origY: this.layout[id].y,
        };
        this.applyAll();
      });
    }

    window.addEventListener('pointermove', (e) => {
      if (!this.editing || !this.dragState) return;
      const dxPct = ((e.clientX - this.dragState.startX) / Math.max(1, window.innerWidth)) * 100;
      const dyPct = ((e.clientY - this.dragState.startY) / Math.max(1, window.innerHeight)) * 100;
      const cfg = this.layout[this.dragState.id];
      cfg.x = Math.max(6, Math.min(94, this.dragState.origX + dxPct));
      cfg.y = Math.max(4, Math.min(96, this.dragState.origY + dyPct));
      this.dragState.el.style.left = `${cfg.x.toFixed(1)}%`;
      this.dragState.el.style.top = `${cfg.y.toFixed(1)}%`;
    }, { passive: true });

    window.addEventListener('pointerup', () => {
      if (this.dragState) {
        this.dragState = null;
        this.save();
      }
    });
  }
}
