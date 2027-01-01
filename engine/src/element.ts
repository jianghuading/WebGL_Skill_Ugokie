/**
 * <ugokie-character src="hero/rig.json" label="..."></ugokie-character>
 *
 * ひとりでに待機し、動作する。クリックか Enter で別の動作に変わる。画面外では休み、
 * システムで「視差効果を減らす」を選んだ人には静止した姿を見せる。
 * src="#id" なら、ページ内の <script type="application/json" id="id"> からリグを読む。
 * 属性：src、label、still（動かさない）、zoom（既定 0.94。揺れるリボンの余白を残す）。
 * イベント："ready"、"action"（detail = 動作名か null）、"error"。
 */
import { Puppet } from './puppet.ts';
import './fighter.ts';

const Base: typeof HTMLElement = globalThis.HTMLElement ?? (class {} as typeof HTMLElement);

export class UgokieCharacterElement extends Base {
  static observedAttributes = ['still'];
  puppet: Puppet | null = null;
  private seen = false;
  private watch: IntersectionObserver | undefined;
  private size: ResizeObserver | undefined;
  private readonly calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly refresh = () => this.update();

  async connectedCallback(): Promise<void> {
    if (this.shadowRoot) { this.observe(); return; }
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host{display:block;aspect-ratio:2/3}canvas{display:block;width:100%;height:100%;outline-offset:2px}</style><canvas></canvas>';
    const canvas = root.querySelector('canvas')!;
    const label = this.getAttribute('label') ?? '';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    try {
      const src = this.getAttribute('src') ?? 'rig.json';
      const puppet = await Puppet.load(canvas, src[0] === '#' ? JSON.parse(document.getElementById(src.slice(1))!.textContent!) : src);
      puppet.view.zoom = Number(this.getAttribute('zoom')) || 0.94;
      // 格闘キャラクターは横に広く動く。ページが大きさを決めていれば、そちらが勝つ。
      if (puppet.rig.skeleton) root.querySelector('style')!.append(`:host{aspect-ratio:${puppet.extent.join('/')}}`);
      puppet.onAction = (name) => this.dispatchEvent(new CustomEvent('action', { detail: name }));
      this.puppet = puppet;
      if (!this.hasAttribute('still')) {
        canvas.style.cursor = 'pointer';
        canvas.tabIndex = 0;
        canvas.addEventListener('click', () => { if (this.moving) puppet.next(); });
        canvas.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          if (this.moving) puppet.next();
        });
      }
      this.dispatchEvent(new Event('ready'));
      if (this.isConnected) this.observe();
    } catch (error) {
      this.dispatchEvent(new CustomEvent('error', { detail: error }));
      console.error(error);
    }
  }

  attributeChangedCallback(): void { if (this.isConnected) this.update(); }

  disconnectedCallback(): void {
    this.puppet?.stop();
    this.watch?.disconnect();
    this.size?.disconnect();
    this.calm?.removeEventListener('change', this.refresh);
    document.removeEventListener('visibilitychange', this.refresh);
  }

  private get moving(): boolean { return !this.hasAttribute('still') && !this.calm?.matches; }

  private observe(): void {
    if (!this.puppet) return;
    this.watch = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; this.update(); });
    this.watch.observe(this);
    this.size = new ResizeObserver(() => { if (!this.moving) this.puppet?.pose(null); });
    this.size.observe(this);
    this.calm?.addEventListener('change', this.refresh);
    document.addEventListener('visibilitychange', this.refresh);
  }

  private update(): void {
    const puppet = this.puppet;
    if (!puppet) return;
    if (this.moving && this.seen && !document.hidden) puppet.resume();
    else {
      puppet.stop();
      if (!this.moving) puppet.pose(null);
    }
  }
}

if (globalThis.customElements && !customElements.get('ugokie-character')) customElements.define('ugokie-character', UgokieCharacterElement);
