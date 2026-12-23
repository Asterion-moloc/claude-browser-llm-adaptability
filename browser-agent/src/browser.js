// Browser layer: launches or attaches to Chrome, describes the page as text,
// and executes simple numbered-element actions. No model-specific code here.
const { chromium } = require('playwright');

const INTERACTIVE =
  'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],' +
  '[role=menuitem],[role=checkbox],[role=radio],[role=option],[onclick],[contenteditable=""],[contenteditable=true]';

class BrowserSession {
  static async start({ cdp, userDataDir, headless = true } = {}) {
    const s = new BrowserSession();
    if (cdp) {
      // Attach to YOUR running Chrome (started with --remote-debugging-port=9222):
      // uses your real tabs, cookies and logins.
      s.browser = await chromium.connectOverCDP(cdp);
      s.ctx = s.browser.contexts()[0] || (await s.browser.newContext());
    } else if (userDataDir) {
      // Persistent profile: logins survive between runs.
      s.ctx = await chromium.launchPersistentContext(userDataDir, { headless });
    } else {
      s.browser = await chromium.launch({ headless });
      s.ctx = await s.browser.newContext();
    }
    s.page = s.ctx.pages()[0] || (await s.ctx.newPage());
    // Follow new tabs opened by clicks.
    s.ctx.on('page', (p) => { s.page = p; });
    return s;
  }

  async observe({ maxElements = 150, maxText = 3000 } = {}) {
    await this.page.waitForLoadState('domcontentloaded').catch(() => {});
    const data = await this.page.evaluate(({ sel, maxElements, maxText }) => {
      document.querySelectorAll('[data-ba-id]').forEach((e) => e.removeAttribute('data-ba-id'));
      const out = [];
      let n = 0;
      for (const el of document.querySelectorAll(sel)) {
        if (out.length >= maxElements) break;
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') continue;
        if (el.disabled) continue;
        const id = ++n;
        el.setAttribute('data-ba-id', String(id));
        const tag = el.tagName.toLowerCase();
        const clip = (s, k = 80) => (s || '').replace(/\s+/g, ' ').trim().slice(0, k);
        const label = clip(el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.getAttribute('alt') || '');
        let line = `[${id}] `;
        if (tag === 'a') line += `link "${label}" -> ${clip(el.getAttribute('href'), 60)}`;
        else if (tag === 'input') {
          const t = el.type || 'text';
          line += `input(${t})`;
          if (el.name) line += ` name="${clip(el.name, 30)}"`;
          if (el.placeholder) line += ` placeholder="${clip(el.placeholder)}"`;
          if (label) line += ` label="${label}"`;
          if (t === 'checkbox' || t === 'radio') line += el.checked ? ' [checked]' : ' [unchecked]';
          else if (t !== 'password') line += ` value="${clip(el.value, 40)}"`;
        } else if (tag === 'select') {
          const opts = [...el.options].map((o) => o.text.trim()).slice(0, 15).join(' | ');
          line += `select value="${clip(el.value, 40)}" options: ${opts}`;
        } else if (tag === 'textarea') line += `textarea placeholder="${clip(el.placeholder)}" value="${clip(el.value, 60)}"`;
        else line += `${el.getAttribute('role') || tag} "${label}"`;
        const inView = r.bottom > 0 && r.top < innerHeight;
        if (!inView) line += ' (offscreen)';
        out.push(line);
      }
      const text = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').slice(0, maxText);
      const scroll = `${Math.round(scrollY)}/${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
      return { elements: out, text, scroll };
    }, { sel: INTERACTIVE, maxElements, maxText });

    return {
      url: this.page.url(),
      title: await this.page.title().catch(() => ''),
      ...data,
    };
  }

  async screenshot() {
    return (await this.page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64');
  }

  el(id) {
    return this.page.locator(`[data-ba-id="${Number(id)}"]`).first();
  }

  // Runs one action; returns a short result string for the model.
  async execute(a) {
    const t = { timeout: 10000 };
    if ('id' in a && (await this.el(a.id).count()) === 0) {
      throw new Error(`No element [${a.id}] on the current page; use an id from the latest listing`);
    }
    switch (a.action) {
      case 'goto': {
        let url = String(a.url || '');
        if (!/^[a-z]+:/i.test(url)) url = 'https://' + url;
        await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        return `Opened ${this.page.url()}`;
      }
      case 'click':
        await this.el(a.id).click(t);
        await this.settle();
        return `Clicked [${a.id}]`;
      case 'type':
        await this.el(a.id).fill(String(a.text ?? ''), t);
        if (a.submit) { await this.el(a.id).press('Enter', t); await this.settle(); }
        return `Typed into [${a.id}]${a.submit ? ' and pressed Enter' : ''}`;
      case 'select':
        await this.el(a.id).selectOption({ label: String(a.value) }, t)
          .catch(() => this.el(a.id).selectOption(String(a.value), t));
        return `Selected "${a.value}" in [${a.id}]`;
      case 'press':
        await this.page.keyboard.press(String(a.key));
        await this.settle();
        return `Pressed ${a.key}`;
      case 'scroll': {
        const dy = (a.direction === 'up' ? -1 : 1) * 700;
        await this.page.mouse.wheel(0, dy);
        await this.page.waitForTimeout(300);
        return `Scrolled ${a.direction === 'up' ? 'up' : 'down'}`;
      }
      case 'back':
        await this.page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
        return 'Went back';
      case 'wait':
        await this.page.waitForTimeout(Math.min(Number(a.ms) || 1000, 10000));
        return 'Waited';
      default:
        throw new Error(`Unknown action "${a.action}"`);
    }
  }

  async settle() {
    await this.page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
    await this.page.waitForTimeout(400);
  }

  async close() {
    if (this.browser) await this.browser.close(); // with CDP this only disconnects
    else if (this.ctx) await this.ctx.close();
  }
}

module.exports = { BrowserSession };
