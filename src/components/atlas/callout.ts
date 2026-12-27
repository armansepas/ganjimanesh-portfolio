import { bindLift } from './focus';
import { iconButton } from './icons';
import * as THREE from 'three';
import type { BrainAtlas, Region } from './brain-atlas';

// A depth-tested ID image gives one anchor per visible patch, including
// asymmetric views of bilateral structures. Never read it on every pointer move.
class MarkerMap {
  private scene = new THREE.Scene();
  private target = new THREE.WebGLRenderTarget(1, 1);
  private pixel = new THREE.Vector2();
  // Red carries the focus mask, green and blue hold the mesh ID. Sampling the
  // mask on the GPU keeps the shadow on the silhouette, not on every fold.
  private contour = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { mask: { value: this.target.texture }, pixel: { value: this.pixel } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 vUv;
      void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
      fragmentShader: `
      uniform sampler2D mask;
      uniform vec2 pixel;
      varying vec2 vUv;
      float sampleMask(vec2 offset) {
        return texture2D(mask, vUv+offset*pixel).r;
      }
      void main(){
        float center=sampleMask(vec2(0.));
        float edge=0., shadow=0.;
        for(int i=0; i<8; i++) {
          float a=float(i)*.785398;
          vec2 dir=vec2(cos(a),sin(a));
          edge+=sampleMask(dir*1.6);
          shadow+=sampleMask(dir*2.8+vec2(0.,2.4));
        }
        float alpha=(1.-center)*(.25*edge+.20*shadow)/8.;
        gl_FragColor=vec4(.23,.085,.04,alpha);
      }
    `,
    }),
  );
  left = 0;
  right = 0;
  private proxies = new Map<
    THREE.Mesh,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  >();

  draw(atlas: BrainAtlas, container: HTMLElement | null) {
    const { renderer, camera, width, height } = atlas;
    const scale = Math.min(1, 1440 / Math.max(width, height));
    this.pixel.set(1 / width, 1 / height);
    const w = Math.ceil(width * scale),
      h = Math.ceil(height * scale);
    const codes = [''];
    for (const mesh of atlas.pickables) {
      const mat = mesh.material as THREE.Material;
      let proxy = this.proxies.get(mesh);
      if (
        !mat.visible ||
        mat.opacity < (atlas.byCode.get(mesh.userData.code)?.surface ? 0.5 : 0.12)
      ) {
        if (proxy) proxy.visible = false;
        continue;
      }
      if (!proxy) {
        proxy = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ toneMapped: false }));
        if (mesh.userData.rise) bindLift(proxy.material, mesh.userData.rise);
        proxy.matrixAutoUpdate = false;
        this.proxies.set(mesh, proxy);
        this.scene.add(proxy);
      }
      proxy.visible = true;
      proxy.geometry = mesh.geometry;
      proxy.matrix.copy(mesh.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
      proxy.material.clippingPlanes = mat.clippingPlanes;
      codes.push(mesh.userData.code);
      proxy.material.color.setHex(codes.length - 1, THREE.LinearSRGBColorSpace);
      proxy.material.color.r = mat.userData.highlight ? 1 : 0;
    }
    this.target.setSize(w, h);
    const pixels = container ? new Uint8Array(w * h * 4) : null;
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.render(this.scene, camera);
      if (pixels) renderer.readRenderTargetPixels(this.target, 0, 0, w, h, pixels);
    } finally {
      renderer.setRenderTarget(previous);
    }
    this.contour.frustumCulled = false;
    renderer.render(this.contour, camera);
    if (!pixels || !container) return;
    this.left = width;
    this.right = 0;
    const groups = new Map<string, number[]>();
    for (let i = 0; i < w * h; i++) {
      const code = codes[pixels[i * 4 + 1] * 256 + pixels[i * 4 + 2]];
      if (!code || !pixels[i * 4 + 3]) continue;
      this.left = Math.min(this.left, ((i % w) * width) / w);
      this.right = Math.max(this.right, (((i % w) + 1) * width) / w);
      if (i % 3 || Math.floor(i / w) % 3) continue;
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
    card.style.visibility = 'hidden';
    card.hidden = false;
    card.scrollTop = 0;
    card.innerHTML = `
      ${pin ? iconButton('close', 'بستن کارت', 'class="ba-close" data-dismiss') : ''}
      <small>${atlas.esc(atlas.displayPath(region).at(-1) || (region.surface ? 'سطح مغز' : 'درون مغز'))}</small>
      <strong>${atlas.esc(region.fa)}</strong>
      <bdi dir="ltr">${atlas.esc(region.latin || region.name)}</bdi>
      ${
        pin
          ? `<p>${atlas.esc(region.description)}</p>
      <div class="ba-chips">${labels.map((t) => `<button class="ba-chip" data-related="${t.id}">${atlas.esc(t.label)}</button>`).join('')}</div>
      <button class="ba-text-button" data-full>مشاهدهٔ کامل ساختار ←</button>`
          : ''
      }`;
    card.querySelector('[data-dismiss]')?.addEventListener('click', () => {
      atlas.hideHover();
      atlas.canvas.focus({ preventScroll: true });
    });
    card.querySelectorAll<HTMLElement>('[data-related]').forEach((button) => {
      button.onclick = () => {
        const layer = labels.find((t) => t.id === button.dataset.related);
        if (layer) {
          atlas.hideHover();
          atlas.selectLayer(layer);
        }
      };
    });
    card.querySelector('[data-full]')?.addEventListener('click', () => atlas.selectRegion(region));
    this.line.parentElement!.style.display = 'none';
    atlas.invalidate();

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const el of [card, this.line])
        el.getAnimations().forEach((animation) => animation.cancel());
      this.line.animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], { duration: 150 });
      card.animate(
        [
          { opacity: 0, scale: '.96' },
          { opacity: 1, scale: '1' },
        ],
        { duration: 170, delay: 80, fill: 'backwards' },
      );
    }
  }

  render(moving: boolean, offset: THREE.Vector3, lift: number) {
    if (moving) this.dirty = true;
    if (this.card.hidden && !this.atlas.selected) return;
    const { atlas, card, dots } = this;
    const { width, height, canvas } = atlas;
    dots.hidden = card.hidden || this.pinned || moving;
    const refresh = !card.hidden && this.dirty && !moving;
    this.map.draw(atlas, refresh ? dots : null);
    if (card.hidden) return;
    if (refresh) {
      this.dirty = false;
      Object.assign(dots.style, {
        left: canvas.offsetLeft + 'px',
        top: canvas.offsetTop + 'px',
        width: width + 'px',
        height: height + 'px',
      });
    }
    this.place(this.anchor.clone().addScaledVector(offset, lift).project(atlas.camera));
  }

  showMixture(point: THREE.Vector3, pin: boolean) {
    const { card, atlas } = this;
    if (card.hidden || this.pinned !== pin) {
      this.pinned = pin;
      card.hidden = false;
      card.classList.toggle('is-pinned', pin);
      card.style.visibility = 'hidden';
      const names = atlas.meshRegions.map((region) => atlas.esc(region.fa));
      card.innerHTML = `
        ${pin ? iconButton('close', 'بستن کارت', 'class="ba-close" data-dismiss') : ''}
        <small>اطلس مغز · نسخهٔ چرخ‌شده</small>
        <strong>همه‌چیز!</strong>
        <p>حافظه، توجه، تصمیم‌گیری… حالا همه با هم‌اند.</p>
        ${pin ? `<small>مواد تشکیل‌دهنده</small><ul class="ba-mix-list">${names.map((name) => `<li>${name}</li>`).join('')}</ul>` : '<small>برای دیدن ترکیبات ضربه بزنید</small>'}`;
      card.querySelector('[data-dismiss]')?.addEventListener('click', () => this.hide());
    }
    this.map.left = atlas.width * 0.29;
    this.map.right = atlas.width * 0.71;
    this.place(point);
  }

  private place(point: THREE.Vector3) {
    const { atlas, card } = this;
    const { width, height, canvas } = atlas;
    const x = ((point.x + 1) * width) / 2,
      y = ((1 - point.y) * height) / 2;
    const w = card.offsetWidth,
      h = card.offsetHeight;
    const right = x >= width / 2;
    // Use the outer edge of the actual rendered silhouette, with a wider
    // margin at home and a viewport clamp at close zoom.
    const gap = Math.max(42, width * 0.045);
    const narrow = width < 2 * w + 100;
    const left = THREE.MathUtils.clamp(
      narrow
        ? (width - w) / 2
        : right
          ? Math.max(x + 112, width * 0.72, this.map.right + gap)
          : Math.min(x - w - 112, width * 0.28 - w, this.map.left - gap - w),
      10,
      width - w - 10,
    );
    const bottom = atlas.root.classList.contains('has-panel') ? 12 : 66;
    const below = narrow && (y < height / 2 || (this.pinned && bottom === 66));
    const safeTop =
      narrow || atlas.root.classList.contains('has-panel')
        ? 10
        : Math.min(height - h - 10, right ? 164 : 92);
    const top = THREE.MathUtils.clamp(
      narrow ? (below ? height - h - bottom : 12) : y - h / 2 - 56,
      safeTop,
      height - h - 10,
    );
    const edge = narrow ? left + w / 2 : right ? left : left + w;
    const end = narrow ? (below ? top : top + h) : top + h / 2;
    const elbow = Math.min(Math.abs(end - y), Math.abs(edge - x) * 0.62);
    const bend = narrow
      ? `${edge} ${y + (end - y) * 0.42}`
      : `${x + Math.sign(edge - x) * elbow} ${end}`;
    card.style.transform = `translate(${left + canvas.offsetLeft}px,${top + canvas.offsetTop}px)`;
    const svg = this.line.parentElement!;
    if (card.style.visibility) {
      card.style.visibility = '';
      svg.style.display = '';
      if (this.pinned)
        card.querySelector<HTMLButtonElement>('[data-dismiss]')!.focus({ preventScroll: true });
    }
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
