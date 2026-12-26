import * as THREE from 'three';
import type { BrainAtlas, Region } from './brain-atlas';

// A small depth-tested ID image gives one anchor per visible patch, including
// asymmetric views of bilateral structures. Never read it on every pointer move.
class MarkerMap {
  private scene = new THREE.Scene();
  private target = new THREE.WebGLRenderTarget(1, 1);
  private proxies = new Map<
    THREE.Mesh,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  >();

  draw(atlas: BrainAtlas, container: HTMLElement) {
    const { renderer, camera, width, height } = atlas;
    const scale = Math.min(1 / 3, 420 / Math.max(width, height));
    const w = Math.ceil(width * scale),
      h = Math.ceil(height * scale);
    const codes = [''];
    for (const mesh of atlas.pickables) {
      const mat = mesh.material as THREE.Material;
      let proxy = this.proxies.get(mesh);
      if (!mat.visible || mat.opacity < 0.5) {
        if (proxy) proxy.visible = false;
        continue;
      }
      if (!proxy) {
        proxy = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ toneMapped: false }));
        proxy.matrixAutoUpdate = false;
        this.proxies.set(mesh, proxy);
        this.scene.add(proxy);
      }
      proxy.visible = true;
      proxy.matrix.copy(mesh.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
      proxy.material.clippingPlanes = mat.clippingPlanes;
      codes.push(mesh.userData.code);
      proxy.material.color.setHex(codes.length - 1, THREE.LinearSRGBColorSpace);
    }
    this.target.setSize(w, h);
    const pixels = new Uint8Array(w * h * 4);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.render(this.scene, camera);
      renderer.readRenderTargetPixels(this.target, 0, 0, w, h, pixels);
    } finally {
      renderer.setRenderTarget(previous);
    }
    const groups = new Map<string, number[]>();
    for (let i = 0; i < w * h; i++) {
      const code = codes[pixels[i * 4 + 1] * 256 + pixels[i * 4 + 2]];
      if (!code || !pixels[i * 4 + 3]) continue;
      if (!groups.has(code)) groups.set(code, []);
      groups.get(code)!.push(i);
    }
    container.replaceChildren();
    for (const [code, indices] of groups) {
      if (indices.length < 5) continue;
      let x = 0,
        y = 0;
      for (const i of indices) {
        x += i % w;
        y += Math.floor(i / w);
      }
      x /= indices.length;
      y /= indices.length;
      // Concave regions can have a centroid outside the actual patch.
      let best = Infinity,
        anchor = 0;
      for (const i of indices) {
        const d = ((i % w) - x) ** 2 + (Math.floor(i / w) - y) ** 2;
        if (d < best) {
          best = d;
          anchor = i;
        }
      }
      const dot = document.createElement('i');
      dot.dataset.region = code;
      dot.style.left = (((anchor % w) + 0.5) * 100) / w + '%';
      dot.style.top = 100 - ((Math.floor(anchor / w) + 0.5) * 100) / h + '%';
      container.append(dot);
    }
  }
}

export class Callout {
  private card: HTMLElement;
  private dots: HTMLElement;
  private line: SVGPathElement;
  private map = new MarkerMap();
  private anchor = new THREE.Vector3();
  private dirty = true;
  pinned = false;

  constructor(private atlas: BrainAtlas) {
    this.card = atlas.root.querySelector('[data-ba-hover]')!;
    this.dots = atlas.root.querySelector('[data-markers]')!;
    this.line = atlas.root.querySelector('[data-leader]')!;
  }

  show(region: Region, pin: boolean) {
    const { atlas, card } = this;
    this.pinned = pin;
    this.anchor.copy(atlas.hitPoint);
    const labels = atlas.layers.filter((layer) => layer.codes.includes(region.code!)).slice(0, 3);
    card.classList.toggle('is-pinned', pin);
    card.hidden = false;
    card.scrollTop = 0;
    card.innerHTML = `
      ${pin ? '<button class="ba-close" aria-label="بستن کارت" data-dismiss>×</button>' : ''}
      <small>${atlas.esc(atlas.displayPath(region).at(-1) || (region.surface ? 'سطح مغز' : 'درون مغز'))}</small>
      <strong>${atlas.esc(region.fa)}</strong>
      <bdi dir="ltr">${atlas.esc(region.latin || region.name)}</bdi>
      ${
        pin
          ? `<p>${atlas.esc(region.description)}</p>
      <small>${labels.map((t) => atlas.esc(t.label)).join(' · ')}</small>
      <button class="ba-text-button" data-full>مشاهدهٔ کامل ساختار ←</button>`
          : ''
      }`;
    card.querySelector('[data-dismiss]')?.addEventListener('click', () => {
      atlas.hideHover();
      atlas.canvas.focus({ preventScroll: true });
    });
    card.querySelector('[data-full]')?.addEventListener('click', () => atlas.selectRegion(region));
    this.line.parentElement!.style.display = '';
    this.position();
    if (pin)
      card.querySelector<HTMLButtonElement>('[data-dismiss]')!.focus({ preventScroll: true });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 170 });
      card.animate(
        [
          { opacity: 0, scale: '.96' },
          { opacity: 1, scale: '1' },
        ],
        { duration: 170, delay: 80, fill: 'backwards' },
      );
    }
  }

  position(moving = false) {
    if (moving) this.dirty = true;
    if (this.card.hidden) return;
    const { atlas, card, dots } = this;
    const { width, height, canvas } = atlas;
    dots.hidden = this.pinned || moving;
    if (!dots.hidden && this.dirty) {
      this.map.draw(atlas, dots);
      this.dirty = false;
      Object.assign(dots.style, {
        left: canvas.offsetLeft + 'px',
        top: canvas.offsetTop + 'px',
        width: width + 'px',
        height: height + 'px',
      });
    }
    const point = this.anchor.clone().project(atlas.camera);
    const x = ((point.x + 1) * width) / 2,
      y = ((1 - point.y) * height) / 2;
    const w = card.offsetWidth,
      h = card.offsetHeight;
    const right = x < width / 2;
    const narrow = width < 2 * w + 100;
    const left = THREE.MathUtils.clamp(
      narrow
        ? (width - w) / 2
        : right
          ? Math.max(x + 94, width * 0.68)
          : Math.min(x - w - 94, width * 0.32 - w),
      10,
      width - w - 10,
    );
    const bottom = atlas.root.classList.contains('has-panel') ? 12 : 66;
    const below = narrow && (y < height / 2 || (this.pinned && bottom === 66));
    const top = THREE.MathUtils.clamp(
      narrow ? (below ? height - h - bottom : 12) : y - h / 2 - 56,
      10,
      height - h - 10,
    );
    const edge = narrow ? left + w / 2 : right ? left : left + w;
    const end = narrow ? (below ? top : top + h) : top + h / 2;
    const bend = narrow ? `${edge} ${y + (end - y) * 0.42}` : `${x + (edge - x) * 0.4} ${end}`;
    card.style.transform = `translate(${left + canvas.offsetLeft}px,${top + canvas.offsetTop}px)`;
    const svg = this.line.parentElement!;
    svg.style.transform = `translate(${canvas.offsetLeft}px,${canvas.offsetTop}px)`;
    this.line.setAttribute('d', `M${x} ${y} L${bend} L${edge} ${end}`);
    svg.querySelector('circle')!.setAttribute('transform', `translate(${x} ${y})`);
  }

  hide() {
    this.pinned = false;
    this.card.hidden = this.dots.hidden = true;
    this.line.parentElement!.style.display = 'none';
    this.dirty = true;
  }
}
