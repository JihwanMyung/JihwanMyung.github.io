'use strict';

(() => {
  const index = document.querySelector('#writing .publication-index');
  const source = 'https://braintimelab.github.io/publications.html';
  const interval = 10 * 60 * 1000;
  const archive = () => [...document.querySelectorAll('#writing .publication-year')];
  const original = new Map([...document.querySelectorAll('#writing li[data-lab]')]
    .map(item => [item.dataset.lab, item]));

  const text = node => node.textContent.replace(/\s+/g, ' ').trim();
  function element(tag, className, label) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (label) node.textContent = label;
    return node;
  }

  // The homepage's verified full-text links and citations stay intact while the
  // lab row is unchanged. Include the links so a new DOI alone triggers an edit.
  async function fingerprint(citation, links) {
    const data = new TextEncoder().encode(JSON.stringify([citation, links]));
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest, 0, 16), b => b.toString(16).padStart(2, '0')).join('');
  }

  function link(href, label, className) {
    const url = new URL(href, source);
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid publication URL');
    const a = element('a', className);
    a.href = url.href;
    const arrow = element('span', className ? 'pub-arrow' : '', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    a.append(label, ' ', arrow);
    return a;
  }

  function render(key, authors, year, body, links, isBook) {
    // Accepted papers can have an unlinked title and a trailing preprint link.
    const primary = links.length && body.startsWith(links[0][0]) ? links.shift() : null;
    const title = primary ? primary[0] : body.split(/\.\s+/)[0].replace(/\.$/, '');
    let details = body.slice(title.length).replace(/^\.?\s*/, '');
    const pmid = details.match(/\bPMID:\s*(\d+)\b/i);
    if (pmid) details = details.replace(pmid[0], '');
    for (const [label] of links) details = details.replace(label, '');
    details = details.replace(/[\s.,;·]+$/, '');
    if (!title || !details) throw Error('Incomplete publication');

    const item = element('li', 'publication');
    item.dataset.lab = key;
    const heading = element('span', 'pub-title', title);
    heading.id = 'paper-' + key;
    item.append(primary ? link(primary[1], heading, 'pub-link') : heading);

    const byline = element('span', 'pub-authors');
    for (const part of authors.split(/(\bMyung J\b)/)) {
      byline.append(part === 'Myung J' ? element('b', '', part) : part);
    }
    const metadata = element('span', 'pub-meta');
    metadata.append(element('span', '', (isBook ? year + ' · ' : '') + details));
    if (pmid && !links.some(([, url]) => url.includes('pubmed.ncbi.nlm.nih.gov/'))) {
      links.push(['PubMed', 'https://pubmed.ncbi.nlm.nih.gov/' + pmid[1] + '/']);
    }
    for (const [label, href] of links) {
      const a = link(href, label);
      a.setAttribute('aria-describedby', heading.id);
      metadata.append(a);
    }
    item.append(byline, metadata);
    return item;
  }

  async function readItem(row, group) {
    const citation = text(row);
    const match = citation.match(/^(.+?)\s+\((\d{4})\)\.\s+(.+)$/);
    if (!match) throw Error('Unknown citation format');
    const [, authors, year, body] = match;
    if (!/\b(?:Myung,?\s+J(?:ihwan)?|J(?:ihwan)?\.?\s+Myung)\b/i.test(authors)) return null;
    const links = [...row.querySelectorAll('a[href]')].map(a => [text(a), a.getAttribute('href')]);
    const key = await fingerprint(citation, links);
    return original.get(key) || render(key, authors, year, body, links, group === 'edited-volumes');
  }

  async function parse(html) {
    // Template content is inert. Only text and checked links enter the page.
    const template = document.createElement('template');
    template.innerHTML = html;
    const sections = template.content.querySelectorAll('.publications > section.publication-year');
    const ids = new Set();
    const seen = new Set();
    const groups = [];
    for (const section of sections) {
      const id = section.id;
      const rows = [...section.querySelectorAll(':scope > ol > li')];
      if (!/^(year-\d{4}|edited-volumes)$/.test(id) || ids.has(id) || !rows.length) {
        throw Error('Invalid publication section');
      }
      ids.add(id);
      const items = (await Promise.all(rows.map(row => readItem(row, id)))).filter(Boolean);
      for (const item of items) {
        if (seen.has(item.dataset.lab)) throw Error('Duplicate publication');
        seen.add(item.dataset.lab);
      }
      if (items.length) groups.push({ id, items });
    }
    // Never replace the complete archive with a partial page or error response.
    if (seen.size < original.size / 2 || !html.includes('</main>')) throw Error('Incomplete archive');
    return groups;
  }

  function buildYear({ id, items }, previous) {
    const list = previous?.querySelector('ol');
    if (list && list.children.length === items.length &&
        items.every((item, i) => list.children[i].dataset.lab === item.dataset.lab)) return previous;

    const section = element('div', 'publication-year');
    const heading = element('h3', '', id === 'edited-volumes' ? 'Edited volumes' : id.slice(5));
    heading.id = id;
    const entries = element('ol', 'publication-list');
    entries.setAttribute('aria-labelledby', id);
    entries.append(...items.map(item => item.cloneNode(true)));
    section.append(heading, entries);
    return section;
  }

  // Keep a reader's place when an earlier year gains or loses publications.
  function readingPosition() {
    if (index.getBoundingClientRect().bottom > 0) return null;
    for (const node of document.querySelectorAll('.publication-year, .publication, .years-link, #about, #contact')) {
      const top = node.getBoundingClientRect().top;
      if (top < -2 || top > innerHeight) continue;
      const year = node.querySelector('h3')?.id;
      return () => {
        const current = year ? document.getElementById(year)?.parentElement :
          node.dataset.lab ? document.querySelector('[data-lab="' + node.dataset.lab + '"]') : node;
        if (current) window.scrollBy({ top: current.getBoundingClientRect().top - top, behavior: 'instant' });
      };
    }
  }

  function update(groups) {
    const old = archive();
    const byId = new Map(old.map(section => [section.querySelector('h3').id, section]));
    const years = groups.map(group => buildYear(group, byId.get(group.id)));
    if (years.length === old.length && years.every((section, i) => section === old[i])) return;

    const target = location.hash.slice(1);
    const newTarget = !document.getElementById(target) && groups.some(g => g.id === target);
    const restore = readingPosition();
    const focused = document.activeElement;
    const orderChanged = old.length !== groups.length ||
      groups.some(({ id }, i) => old[i] !== byId.get(id));

    if (orderChanged) {
      index.replaceChildren(...years.map(section => {
        const heading = section.querySelector('h3');
        const a = element('a', '', heading.textContent);
        a.href = '#' + heading.id;
        return a;
      }));
      old.forEach(section => section.remove());
      index.after(...years);
    } else {
      years.forEach((section, i) => {
        if (section !== old[i]) old[i].replaceWith(section);
      });
    }
    if (focused?.href && !focused.isConnected) {
      [...index.parentElement.querySelectorAll('a')].find(a => a.href === focused.href)?.focus({ preventScroll: true });
    }
    if (newTarget) document.getElementById(target).scrollIntoView({ behavior: 'instant' });
    else restore?.();
  }

  let pending = false;
  let lastCheck = 0;
  let lastPage;
  async function refresh() {
    if (pending || document.hidden) return;
    pending = true;
    lastCheck = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(source, {
        cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw Error('HTTP ' + response.status);
      const html = await response.text();
      if (html === lastPage) return;
      update(await parse(html));
      lastPage = html;
    } catch (error) {
      console.warn('Keeping the last available publication list.', error);
    } finally {
      clearTimeout(timeout);
      pending = false;
    }
  }

  refresh();
  setInterval(refresh, interval);
  document.addEventListener('visibilitychange', () => {
    if (Date.now() - lastCheck >= interval) refresh();
  });
  window.addEventListener('online', refresh);
})();
