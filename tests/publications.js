// Run with playwright-cli against a local preview. All lab responses are simulated.
(async page => {
  const tab = await page.context().newPage();
  const lab = 'https://braintimelab.github.io/publications.html';
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const group = (year, entries) =>
    '<section class="publication-year" id="year-' + year + '"><h2>' + year + '</h2><ol>' + entries + '</ol></section>';
  const row = (year, number) =>
    '<li>Myung J (' + year + '). <a href="https://example.org/' + number + '">Sample ' + number + '</a>. Journal.</li>';
  const archive = group(2025, Array.from({length: 52}, (_, i) => row(2025, i)).join(''));
  const wrap = content => '<main><div class="publications">' + content + '</div></main>';
  let body = wrap(archive);
  let calls = 0;
  const count = () => tab.locator('.publication').count();
  const latest = tab.locator('#year-2027 + ol');
  const tick = async () => {
    const next = tab.waitForResponse(lab, { timeout: 5000 });
    await tab.clock.fastForward(600001);
    await next;
  };

  try {
    await tab.clock.install();
    await tab.route(lab, route => {
      calls++;
      return route.fulfill({body, contentType: 'text/html', headers: {'Access-Control-Allow-Origin': '*'}});
    });
    await tab.goto('http://127.0.0.1:51814/#writing');
    await tab.locator('a[href="https://example.org/0"]').waitFor({timeout: 5000});
    check(calls === 1 && await count() === 52, 'initial fetch');

    body = wrap(group(2027, row(2027, 53)) + archive);
    await tick();
    await latest.waitFor({timeout: 5000});
    check(await count() === 53 && await tab.locator('.publication-index a').first().innerText() === '2027', 'year added');

    body = wrap(group(2027, '<li>Myung J (2027). Sample 53. Journal. Accepted. <a href="https://example.org/53">Preprint</a>.</li>') + archive);
    await tick();
    await latest.getByText('Preprint', {exact: false}).waitFor({timeout: 5000});
    check((await latest.innerText()).includes('Accepted') && !await latest.locator('.pub-link').count(), 'acceptance and secondary link');

    const warning = tab.waitForEvent('console', {predicate: m => m.text().includes('Keeping the last available publication list'), timeout: 5000});
    body = wrap(archive).replace('https://example.org/0', 'javascript:void(0)');
    await tick();
    await warning;
    check(await count() === 53, 'unsafe response discarded');

    body = wrap(archive);
    await tick();
    await latest.waitFor({state: 'detached', timeout: 5000});
    check(await count() === 52 && !await tab.locator('.publication-index a[href="#year-2027"]').count(), 'year removed');
    return 'Publication refresh checks passed';
  } finally {
    await tab.close();
  }
})
