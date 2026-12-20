import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer, preview } from 'vite';

// Development checks simulate the API or use opt-in mocks. Production checks serve dist.
const useMockMode = process.argv.includes('--mock');
const useProductionBuild = process.argv.includes('--production');
const server = useProductionBuild
  ? await preview({ preview: { host: '127.0.0.1', port: 0 } })
  : await createServer({
    server: { host: '127.0.0.1', port: 0 },
    define: {
      'import.meta.env.VITE_USE_MOCK_MATCHES': JSON.stringify(useMockMode ? 'true' : 'false'),
    },
  });
if (!useProductionBuild) await server.listen();
const origin = server.resolvedUrls.local[0];
// Isolate storage and browser state from the user's normal Chrome profile.
const profile = await mkdtemp(path.join(tmpdir(), 'acop-browser-'));
const browser = spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
let checks = 0;
try {
  const debugUrl = await new Promise((resolve, reject) => {
    let output = '';
    browser.stderr.on('data', (data) => { output += data.toString(); const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) resolve(match[1]); });
    browser.once('error', reject);
    browser.once('exit', (code) => reject(new Error(`Chrome exited ${code}`)));
  });
  const port = new URL(debugUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(({ type }) => type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let id = 0;
  // Match asynchronous CDP replies to their requests using protocol message IDs.
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => { const value = JSON.parse(data); if (pending.has(value.id)) { const { resolve, reject } = pending.get(value.id); pending.delete(value.id); if (value.error) reject(new Error(JSON.stringify(value.error))); else resolve(value.result); } });
  const command = (method, params = {}) => new Promise((resolve, reject) => { const seq = ++id; pending.set(seq, { resolve, reject }); socket.send(JSON.stringify({ id: seq, method, params })); });
  const evaluate = async (expression) => { const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  // Return primitives across CDP; serializing DOM nodes can fail on deep references.
  const waitFor = async (expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(`Boolean(${expression})`)) return; await delay(50); } throw new Error(`Timed out: ${expression}`); };
  const check = async (name, fn) => { await fn(); checks++; console.log(`PASS ${name}`); };
  await command('Page.enable');
  // Headless tabs need an active document to dispatch native focusin events.
  await command('Emulation.setFocusEmulationEnabled', { enabled: true });
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `window.__scrolls=[];const nativeScroll=window.scrollTo;window.scrollTo=function(...args){if(typeof args[0] === "object") window.__scrolls.push({options:args[0]});return nativeScroll.apply(this,args)};` });
  const navigate = async (route = '/matches') => { await command('Page.navigate', { url: `${origin.replace(/\/$/, '')}${route}` }); await waitFor('document.querySelector(".matches-state") && !document.querySelector(".matches-state").textContent.includes("Loading")'); };
  if (useProductionBuild) {
    const errors = [];
    socket.addEventListener('message', ({ data }) => {
      const { method, params } = JSON.parse(data);
      if (method === 'Runtime.exceptionThrown') errors.push((params.exceptionDetails.exception?.description ?? params.exceptionDetails.text).split('\n')[0]);
      if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) {
        const message = params.args.map(arg => arg.value ?? arg.description).join(' ');
        if (params.type === 'error' || /hydrat|server-rendered/i.test(message)) errors.push(message);
      }
    });
    await command('Runtime.enable');
    await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const html = await (await fetch(origin)).text();
    const renderTime = Number(html.match(/data-rendered-at="(\d+)"/)?.[1]);
    assert.ok(Number.isFinite(renderTime), 'The build must include a prerendered clock snapshot');
    const afterDeadline = renderTime < Date.parse('2026-12-01T23:59:00+01:00');
    const browserTime = Date.parse(afterDeadline ? '2026-12-07T10:00:00+01:00' : '2026-11-15T10:00:00+01:00');
    await command('Page.addScriptToEvaluateOnNewDocument', { source: `
      Date.now = () => ${browserTime};
      const rememberHeading = new MutationObserver(() => {
        window.__prerenderedHeading = document.querySelector('#root h1');
        if (window.__prerenderedHeading) rememberHeading.disconnect();
      });
      rememberHeading.observe(document, { childList: true, subtree: true });
    ` });
    await check('Prerendered home and merchandise hydrate across countdown deadlines', async () => {
      for (const route of ['/', '/merchandise', '/merchandise/jersey', '/merchandise/t-shirt']) {
        const home = route === '/';
        // Vite Preview serves directory indexes with a slash. Vercel also serves the clean URL.
        const documentPath = home ? route : route + '/';
        const selector = home ? '.hero-countdown' : '.merch-page-countdown';
        const currentMessage = home
          ? (afterDeadline ? 'The Games are on!' : 'Registration closes in')
          : (afterDeadline ? 'The merch presale has ended.' : 'Merch presale ends in');
        errors.length = 0;
        await command('Page.navigate', { url: new URL(documentPath, origin).href });
        await waitFor(`location.pathname === ${JSON.stringify(documentPath)} && document.querySelector("${selector}")?.textContent.includes(${JSON.stringify(currentMessage)})`);
        assert.equal(await evaluate('new URL(document.querySelector("link[rel=canonical]").href).pathname'), route);
        assert.deepEqual(errors, [], route);
        assert.equal(await evaluate('window.__prerenderedHeading === document.querySelector("#root h1")'), true, route);
        if (route !== '/') {
          await evaluate('document.querySelector(".carousel-arrow.next").click()');
          await waitFor('document.querySelector(".carousel-count")?.textContent.startsWith("2 /")');
          assert.ok(await evaluate('document.querySelector(".carousel-main img").decode().then(() => document.querySelector(".carousel-main img").naturalWidth > 0)'));
        }
      }
    });
    await check('Production Matches loads its schedule, Battle Page, Standings and Knockouts', async () => {
      await command('Page.addScriptToEvaluateOnNewDocument', { source: `
        const teamA = { id: 'a', name: 'Production fixture team A' };
        const teamB = { id: 'b', name: 'Production fixture team B' };
        const nativeFetch = window.fetch;
        window.fetch = (input, options) => {
          const headers = { 'X-Matches-Data-Updated-At': new Date(Date.now()).toISOString() };
          if (input === '/api/matches') return Promise.resolve(Response.json([{
            matchId: 'VB-PROD', sport: 'volleyball', day: 1, scheduledAt: '2026-12-05T10:00:00+01:00',
            stage: 'Group A', court: 'Court A', status: 'FINISHED', teamA, teamB, scoreA: 1, scoreB: 1,
            scoring: { competitionKey: 'open', stageKey: 'GROUP', sets: [{ number: 1, scoreA: 15, scoreB: 11 }, { number: 2, scoreA: 10, scoreB: 15 }] },
          }, {
            matchId: 'VB-FINAL', sport: 'volleyball', day: 2, scheduledAt: '2026-12-06T15:00:00+01:00',
            stage: 'Final', court: 'Court A', status: 'UPCOMING', teamA, teamB, scoreA: null, scoreB: null,
            scoring: { competitionKey: 'open', stageKey: 'FINAL' },
          }], { headers }));
          if (input === '/api/standings') return Promise.resolve(Response.json({
            state: 'provisional', groups: [{
              sport: 'volleyball', competitionKey: 'open', groupId: 'A', incomplete: false,
              rows: [teamA, teamB].map(team => ({
                rank: 1, tied: true, team, played: 1, wins: 0, draws: 1, losses: 0, points: 1,
                qualification: { position: 'advance', confirmed: false },
              })),
            }],
          }, { headers }));
          return nativeFetch(input, options);
        };
      ` });
      errors.length = 0;
      await command('Page.navigate', { url: new URL('/matches/', origin).href });
      await waitFor('location.pathname === "/matches/" && document.querySelector(".matches-sync time")');
      await evaluate('document.querySelector(".matches-day-selector button").click()');
      await waitFor('document.querySelector("[data-match-id=VB-PROD] a")');
      assert.equal(await evaluate('document.querySelectorAll(".matches-sport-selector button").length'), 6);
      await evaluate('document.querySelector("[data-match-id=VB-PROD] a").click()');
      await waitFor('location.pathname === "/matches/VB-PROD" && document.querySelectorAll(".battle-page__set").length === 2');
      assert.equal(await evaluate('document.querySelector(".nav-matches").ariaCurrent'), 'location');
      await evaluate('document.querySelector(".battle-page__back").click()');
      await waitFor('location.pathname === "/matches" && document.querySelector("[data-match-id=VB-PROD]")');
      await evaluate('document.querySelector("#matches-tab-standings").click()');
      await waitFor('document.querySelectorAll(".matches-standings__table tbody tr").length === 2');
      await evaluate('document.querySelector("#matches-tab-knockouts").click()');
      await waitFor('document.querySelector("[data-match-id=VB-FINAL] .matches-match-card--featured")');
      assert.deepEqual(errors, []);
    });
  } else if (useMockMode) {
    await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await check('Actual development flag loads mock fixtures for every sport and both days', async () => {
      await command('Page.navigate', { url: `${origin}matches` });
      await waitFor('document.querySelector(".matches-controls")');
      await evaluate('document.querySelectorAll(".matches-day-selector button")[0].click()');
      await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
      for (const sport of [0, 1, 2, 5]) {
        await evaluate(`document.querySelectorAll('.matches-sport-selector button')[${sport}].click()`);
        await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
        assert.equal(await evaluate('document.querySelectorAll(".matches-status--live").length'), 2);
        assert.match(await evaluate('document.querySelector(".matches-list").textContent'), /Demo Harbor Comets/);
        await evaluate('document.querySelectorAll(".matches-day-selector button")[1].click()');
        await waitFor('document.querySelectorAll(".matches-match-card").length === 2');
        await evaluate('document.querySelectorAll(".matches-day-selector button")[0].click()');
        await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
      }
      assert.equal(await evaluate('document.querySelectorAll(".matches-sport-selector button").length'), 6);
      assert.equal(await evaluate('document.body.textContent.includes("Unclassified badminton fixtures")'), false);
      for (const competition of [3, 4]) {
        await evaluate(`document.querySelectorAll('.matches-sport-selector button')[${competition}].click()`);
        await waitFor('document.querySelector(".matches-state h2")?.textContent === "No matches scheduled"');
      }
      await command('Page.navigate', { url: `${origin}matches/BD01` });
      await waitFor('document.querySelector(".battle-page__scoreboard")');
      await evaluate('document.querySelector(".battle-page__back").click()');
      await waitFor('location.pathname === "/matches" && document.querySelectorAll(".matches-match-card").length === 10');
      assert.equal(await evaluate('document.querySelector(".matches-sport-selector button[aria-pressed=true]").textContent'), 'Volleyball');
    });
    await check('Actual mock LIVE target centers after smooth scrolling without a tournament-date dependency', async () => {
      await command('Page.navigate', { url: `${origin}matches` });
      await waitFor('document.querySelector(".matches-controls")');
      await evaluate('document.querySelectorAll(".matches-sport-selector button")[0].click(); document.querySelectorAll(".matches-day-selector button")[0].click()');
      await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
      await waitFor('(() => {const card=document.querySelector("[data-match-id=VB02]");if(!card)return false;const r=card.getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-(innerHeight+document.querySelector(".nav").getBoundingClientRect().bottom)/2)<3})()');
      assert.equal(await evaluate('document.querySelector(".matches-controls").dataset.hidden'), 'true');
      const count = await evaluate('window.__scrolls.length');
      await evaluate('document.querySelector("#matches-tab-standings").click()');
      await waitFor('document.querySelector(".matches-state")');
      await evaluate('document.querySelector("#matches-tab-list").click()');
      await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
      await delay(100);
      assert.equal(await evaluate('window.__scrolls.length'), count, 'Tab rerender must not restart automatic scrolling');
    });
    await check('Mock score boxes fit single/double/triple digits on cards and Battle Pages', async () => {
      for (const width of [1280, 768, 390, 320]) {
        await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        for (const sport of [0, 1]) {
          await evaluate(`document.querySelectorAll('.matches-sport-selector button')[${sport}].click()`);
          await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
          assert.equal(await evaluate('[...document.querySelectorAll(".matches-score")].every(el => el.scrollWidth <= el.clientWidth+1)'), true, `Card score overflow at ${width}`);
          assert.equal(await evaluate('[...document.querySelectorAll(".matches-match-card")].every(el => el.scrollWidth <= el.clientWidth+1)'), true, `Card overflow at ${width}`);
        }
      }
      for (const id of ['VB07', 'VB08', 'VB09', 'VB10', 'BB01']) {
        await command('Page.navigate', { url: `${origin}matches/${id}` });
        await waitFor('document.querySelector(".battle-page__scoreboard")');
        for (const width of [1280, 768, 390, 320]) {
          await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
          assert.equal(await evaluate('document.querySelector(".matches-score").scrollWidth <= document.querySelector(".matches-score").clientWidth+1'), true, `Battle score overflow ${id} at ${width}`);
          assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Battle overflow ${id} at ${width}`);
        }
      }
    });
    await check('Direct mock VB02 Battle Page has complete scoreboard/lineups; VB01 has fallbacks', async () => {
      await command('Page.navigate', { url: `${origin}matches/VB02` });
      await waitFor('document.querySelector(".battle-page__scoreboard")');
      assert.match(await evaluate('document.querySelector(".battle-page__header").textContent'), /Demo Harbor Comets vs Demo Forest Owls/);
      assert.match(await evaluate('document.querySelector(".battle-page__metadata").textContent'), /Demo Court A/);
      assert.equal(await evaluate('document.querySelectorAll(".battle-page__lineup li").length'), 16);
      assert.equal(await evaluate('document.querySelectorAll(".battle-page__captain").length'), 2);
      assert.equal(await evaluate('document.querySelector(".matches-status").textContent.includes("LIVE")'), true);
      assert.equal(await evaluate('Array.from(document.querySelectorAll(".matches-team-logo")).filter(logo => logo.tagName === "IMG" && logo.src.startsWith("data:image/svg+xml")).length'), 4);
      await command('Page.navigate', { url: `${origin}matches/VB01` });
      await waitFor('document.querySelector(".battle-page__scoreboard")');
      assert.match(await evaluate('document.querySelector(".battle-page__unavailable").textContent'), /Lineup not available yet/);
      assert.equal(await evaluate('document.querySelectorAll(".matches-team-logo--fallback").length'), 2);
    });
  } else {
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    const nativeFetch = window.fetch;
    const originalNow = Date.now;
    let clockOffset = 0;
    Date.now = () => originalNow() + clockOffset;
    window.__advanceFeed = (ms) => {
      clockOffset += ms;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    window.__feedRequests = 0;
    window.__standingsRequests = 0;
    window.fetch = async (input, options) => {
      if (input === '/api/standings') {
        window.__standingsRequests++;
        if (window.__STANDINGS_ERROR__) return new Response(null, { status: 503 });
        return Response.json(window.__STANDINGS_FIXTURE__ ?? { state: 'unconfigured', groups: [] },
          { headers: { 'X-Matches-Data-Updated-At': new Date(Date.now()).toISOString() } });
      }
      if (input !== '/api/matches') return nativeFetch(input, options);
      window.__feedRequests++;
      await new Promise(resolve => setTimeout(resolve, 150));
      options.signal.throwIfAborted();
      if (window.__ACOP_TEST_ERROR__) return new Response(null, { status: 503 });
      if (!window.__FEED_STALE) window.__FEED_TIMESTAMP = new Date(Date.now()).toISOString();
      return Response.json(window.__ACOP_TEST_MATCHES__ ?? [], { headers: {
        'X-Matches-Data-Updated-At': window.__FEED_TIMESTAMP,
        'X-Matches-Cache': window.__FEED_STALE ? 'STALE' : 'REFRESH',
        'X-Matches-Stale': String(Boolean(window.__FEED_STALE)),
      } });
    };
  ` });
  await navigate();
  await check('Empty schedule, tabs, day controls, and selected competition persistence', async () => {
    for (let index = 0; index < 6; index++) {
      await evaluate(`document.querySelectorAll(".matches-sport-selector button")[${index}].click()`);
      await waitFor(`document.querySelectorAll(".matches-sport-selector button")[${index}].ariaPressed === "true"`);
      assert.equal(await evaluate('document.querySelector(".matches-state h2").textContent'), 'No matches scheduled');
      assert.equal(await evaluate('document.querySelector(".matches-state p").textContent'), 'There are no matches scheduled for this competition on the selected day.');
    }
    await evaluate('document.querySelector("#matches-tab-knockouts").click()');
    await waitFor('document.querySelector(".matches-state p")?.textContent === "There are no knockout matches scheduled for this competition."');
    assert.equal(await evaluate('document.querySelector(".matches-state h2").textContent'), 'No matches scheduled');
    await evaluate('document.querySelector("#matches-tab-list").click()');
    await evaluate('document.querySelectorAll(".matches-sport-selector button")[5].click()');
    assert.equal(await evaluate('localStorage.getItem("acop.matches.sport")'), 'chess');
    await navigate();
    assert.equal(await evaluate('document.querySelector(".matches-sport-selector button[aria-pressed=true]").textContent'), 'Chess');
    await evaluate('document.querySelector("#matches-tab-standings").click()');
    await waitFor('document.querySelector(".matches-state")?.textContent.includes("Standings not configured")');
    // Exercise actual native key events after extracting the named tab handler.
    await evaluate('document.querySelector("#matches-tab-standings").focus()');
    for (const [key, selected] of [['ArrowLeft', 'list'], ['ArrowRight', 'standings'], ['Home', 'list'], ['End', 'knockouts'], ['ArrowRight', 'list']]) {
      await command('Input.dispatchKeyEvent', { type: 'keyDown', key });
      await waitFor(`document.querySelector('#matches-tab-${selected}').getAttribute('aria-selected') === 'true'`);
      assert.equal(await evaluate('document.activeElement.id'), `matches-tab-${selected}`);
    }
    await evaluate('document.querySelector("#matches-tab-list").click()');
    await evaluate(`document.querySelectorAll(".matches-day-selector button")[0].click();
      window.__ACOP_TEST_MATCHES__ = [{
        matchId: "CH-DAY-2", sport: "chess", day: 2, scheduledAt: "2026-12-06T09:00:00+01:00",
        stage: "Group A", court: "Court A", status: "UPCOMING", scoreA: null, scoreB: null,
        teamA: { id: "a", name: "Team A" }, teamB: { id: "b", name: "Team B" },
      }];
      window.__advanceFeed(31000)`);
    await waitFor('!document.querySelector(".matches-sync").textContent.includes("Updating")');
    assert.equal(await evaluate('document.querySelector(".matches-state h2").textContent'), 'No matches scheduled');
    await evaluate('document.querySelectorAll(".matches-day-selector button")[1].click()');
    await waitFor('document.querySelector("[data-match-id=CH-DAY-2]")');
    assert.equal(await evaluate('Boolean(document.querySelector(".matches-state"))'), false);
    await evaluate('localStorage.setItem("acop.matches.sport", "invalid")');
    await navigate();
    assert.equal(await evaluate('document.querySelector(".matches-sport-selector button[aria-pressed=true]").textContent'), 'Volleyball');
  });

  await check('Navbar and page fit desktop, tablet, and mobile widths', async () => {
    for (const width of [1920, 1440, 1280, 1181, 1180, 1024, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Page overflow at ${width}`);
      if (width > 1180) assert.equal(await evaluate('document.querySelector(".nav-brand").getBoundingClientRect().right <= document.querySelector(".nav-links").getBoundingClientRect().left'), true, `Navbar overlap at ${width}`);
    }
    await evaluate('document.querySelector(".nav-toggle").click()');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".nav-links")).display'), 'flex');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".nav-links a")].map(link => link.textContent.trim())'),
      ['Home', 'About', 'Sports', 'Memories', 'Merchandise', 'Vendors', 'FAQ', 'Organisers', 'Schedule & Results']);
    assert.equal(await evaluate('document.querySelector(".nav-matches").ariaCurrent'), 'location');
    assert.ok(await evaluate('Boolean(document.querySelector(".footer-links a[href*=instagram]"))'));
    await evaluate('document.querySelector(".nav-toggle").click()');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".nav-links")).display'), 'none');
    await evaluate('document.querySelector(".nav-brand").click()');
    await waitFor('location.pathname === "/" && document.querySelector("#faq")');
    await evaluate('document.querySelector(".nav-toggle").click()');
    assert.ok(await evaluate(`[...document.querySelectorAll('.nav-links a[href^="/#"]')].every(link => document.getElementById(link.hash.slice(1)))`));
    assert.equal(await evaluate('document.querySelector(".nav-matches").ariaCurrent'), null);
    await evaluate('document.querySelector(".nav-matches").click()');
    await waitFor('location.pathname === "/matches" && document.querySelector(".nav-matches").ariaCurrent === "location"');
    assert.equal(await evaluate('document.querySelector(".nav-toggle").ariaExpanded'), 'false');
    await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate(`document.querySelector('.nav-links a[href="/merchandise/t-shirt"]').click()`);
    await waitFor('location.pathname === "/merchandise/t-shirt"');
    await evaluate(`document.querySelector('.nav-links a[href="/memories"]').click()`);
    await waitFor('location.pathname === "/memories" && document.querySelectorAll(".memories-page .story").length === 9');
    assert.equal(await evaluate('document.querySelector(".nav-links .active").textContent'), 'Memories');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".memories-page .roll article a")].map(a => a.pathname)'),
      ['/matches/V13', '/matches/B09', '/matches/F19', '/matches/MD19', '/matches/XD13', '/matches/C01']);
    assert.ok(await evaluate(`document.querySelector('.memories-page .story a[href="/matches/C40"]') !== null`));
    await evaluate('document.querySelector(".nav-matches").click()');
    await waitFor('location.pathname === "/matches" && document.querySelector(".matches-state h2")?.textContent === "No matches scheduled"');
  });
  await check('Standings reuse the active feed, retain group and rows through an error, and recover', async () => {
    await evaluate(`(() => {
      const makeRow = (id, name, rank, tied, position) => ({
        rank, tied, team: { id, name }, played: 0, wins: 0, draws: 0, losses: 0, points: 0,
        qualification: { position, confirmed: false },
      });
      const group = (groupId, rows, incomplete = false) => ({
        sport: 'volleyball', competitionKey: 'open', groupId, incomplete, rows,
      });
      window.__STANDINGS_FIXTURE__ = { state: 'provisional', groups: [
        group('A', [makeRow('c', 'Incomplete team', 1, false, null)], true),
        group('B', [makeRow('a', 'Very long standings team name', 1, true, null), makeRow('b', 'Second team', 1, true, null)]),
      ] };
      document.querySelector('#matches-tab-standings').click();
    })()`);
    await waitFor('document.querySelector(".matches-standings__notice")');
    await evaluate('document.querySelectorAll(".matches-group-selector button")[1].click()');
    await waitFor('document.querySelector("caption")?.textContent.includes("Group B")');
    assert.equal(await evaluate('document.querySelectorAll("tbody tr[data-qualification]").length'), 0);
    assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'), 2);
    assert.match(await evaluate('document.querySelector(".matches-standings__note").textContent'), /share a rank/);
    assert.equal(await evaluate('Boolean(document.querySelector(".matches-standings__tiebreakers"))'), false);
    const calls = await evaluate('window.__standingsRequests');
    const matchesCalls = await evaluate('window.__feedRequests');
    await evaluate('document.querySelectorAll(".matches-sport-selector button")[1].click()');
    await waitFor('document.querySelector(".matches-state")?.textContent.includes("not configured")');
    await evaluate('document.querySelectorAll(".matches-sport-selector button")[0].click()');
    await waitFor('document.querySelector("caption")?.textContent.includes("Group B")');
    await evaluate('window.__keptStandingsRow=document.querySelector("tbody tr");window.__STANDINGS_ERROR__=true;window.__advanceFeed(31000)');
    await waitFor('document.querySelector(".matches-sync__warning")?.textContent.includes("Standings may be outdated")');
    assert.equal(await evaluate('document.querySelector("tbody tr") === window.__keptStandingsRow'), true);
    assert.equal(await evaluate('window.__standingsRequests'), calls + 1);
    assert.equal(await evaluate('window.__feedRequests'), matchesCalls);
    await evaluate(`window.__STANDINGS_ERROR__=false;
      const [a,b]=window.__STANDINGS_FIXTURE__.groups[1].rows;
      a.tied=false; a.qualification.position='advance'; b.tied=false; b.rank=2;
      window.__STANDINGS_FIXTURE__.groups[1].tiebreakers = [
        'Tie resolved by point difference.',
        'Tie resolved by official committee decision after the tournament organisers reviewed the tied positions.',
      ];
      window.__advanceFeed(31000)`);
    await waitFor('document.querySelector("tbody tr[data-qualification=advance]")');
    assert.equal(await evaluate('document.querySelectorAll(".matches-standings__table + .matches-standings__tiebreakers li .icon").length'), 2);
    assert.equal(await evaluate('document.querySelector("tbody tr") === window.__keptStandingsRow'), true);
    assert.equal(await evaluate('document.querySelector(".matches-sync__warning").textContent'), '');
    assert.equal(await evaluate('window.__standingsRequests'), calls + 2);
    await evaluate('document.querySelector("#matches-tab-list").click()');
    await waitFor('document.querySelector(".matches-day-selector button")');
    await evaluate('document.querySelector("#matches-tab-standings").click()');
    await waitFor('document.querySelector("caption")?.textContent.includes("Group B")');
    assert.equal(await evaluate('window.__standingsRequests'), calls + 2);

    await evaluate('document.querySelector("#matches-tab-list").click()');
    await waitFor('document.querySelector(".matches-state h2")?.textContent === "No matches scheduled" && !document.querySelector(".matches-sync").textContent.includes("Updating")');
    const activeMatchesCalls = await evaluate('window.__feedRequests');
    await evaluate('window.__advanceFeed(31000)');
    await waitFor(`window.__feedRequests === ${activeMatchesCalls + 1} && !document.querySelector(".matches-sync").textContent.includes("Updating")`);
    assert.equal(await evaluate('window.__standingsRequests'), calls + 2, 'Inactive Standings should not poll');

    await evaluate(`window.__STANDINGS_FIXTURE__.groups[1].rows[0].points = 3;
      document.querySelector("#matches-tab-standings").click()`);
    await waitFor('document.querySelector(".matches-standings__table tbody td:last-child")?.textContent === "3"');
    assert.equal(await evaluate('window.__standingsRequests'), calls + 3, 'Returning to overdue Standings should fetch once');
    assert.equal(await evaluate('window.__feedRequests'), activeMatchesCalls + 1);
  });
  await check('All six standings tables show W, L and optional D without Played at desktop and mobile widths', async () => {
    const competitions = [
      ['volleyball', 'open'], ['basketball', 'open'], ['futsal', 'open'],
      ['badminton', 'mens-doubles'], ['badminton', 'mixed-doubles'], ['chess', 'open'],
    ];
    const groups = competitions.map(([sport, competitionKey], index) => ({
      sport, competitionKey, groupId: 'A', incomplete: false,
      rows: [{
        rank: 1, tied: false, team: { id: String(index), name: `Long standings team name ${index}` },
        played: sport === 'basketball' ? 5 : 6, wins: 3, losses: 2, points: 9,
        ...(sport !== 'basketball' && { draws: 1 }),
        qualification: { position: sport === 'chess' ? 'C1' : 'advance', confirmed: false },
      }],
    }));
    await navigate();
    await evaluate(`window.__STANDINGS_FIXTURE__=${JSON.stringify({ state: 'provisional', groups })};
      document.querySelector("#matches-tab-standings").click()`);
    await waitFor('document.querySelector(".matches-standings__table")');
    for (const width of [1280, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const [index, [sport, key]] of competitions.entries()) {
        const label = `${sport} / ${key} at ${width}px`;
        await evaluate(`document.querySelectorAll(".matches-sport-selector button")[${index}].click()`);
        await waitFor(`document.querySelector(".matches-standings__team")?.textContent.includes("Long standings team name ${index}")`);
        const hasDraws = sport !== 'basketball';
        const win = sport === 'basketball' ? '1 pt' : sport === 'chess' ? '2 pts' : '3 pts';
        assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-standings__table + .matches-standings__points > span")].map(el => el.textContent)'), [
          `Win = ${win}`, 'Loss = 0 pts', ...(hasDraws ? ['Draw = 1 pt'] : []),
        ], label);
        assert.equal(await evaluate('document.querySelector(".matches-standings__points").textContent.includes("·")'), false, label);
        assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-standings__table thead th")].map(el => [el.textContent, el.getAttribute("aria-label")])'), [
          ['Rank', null], ['Team', null], ['W', 'Won'], ['L', 'Lost'],
          ...(hasDraws ? [['D', 'Drawn']] : []), ['Pts', 'Tournament points'],
        ], label);
        assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-standings__table tbody td")].map(el => el.textContent)'), hasDraws ? ['1', '3', '2', '1', '9'] : ['1', '3', '2', '9'], label);
        assert.ok(await evaluate('(() => {const panel=document.querySelector(".matches-standings");return panel.scrollWidth<=panel.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth})()'), label);
        assert.ok(await evaluate('Boolean(document.querySelector(".matches-standings__team .matches-team-logo") && document.querySelector("tbody tr[data-qualification]"))'), label);
      }
    }
  });
  await check('Direct missing-match route and reload', async () => { await navigate('/matches/unknown'); assert.match(await evaluate('document.querySelector(".matches-state").textContent'), /Match not found/); await navigate('/matches/unknown'); assert.equal(await evaluate('document.querySelector(".nav-matches").ariaCurrent'), 'location'); });
  const fixture = Array.from({ length: 10 }, (_, index) => ({ matchId: `TEST${String(index).padStart(2, '0')}`, sport: 'volleyball', day: 1, scheduledAt: `2026-12-05T${String(8 + index).padStart(2, '0')}:00:00+01:00`, stage: 'Test stage', court: 'Test court', status: index === 5 || index === 6 ? 'LIVE' : index < 5 ? 'FINISHED' : 'UPCOMING', teamA: { id: 'a', name: 'Very long test team name that should wrap safely', logo: '/missing-test-logo.png', players: [{ id: 'p1', name: 'First', isCaptain: false }, { id: 'p2', name: 'Captain', isCaptain: true }] }, teamB: { id: 'b', name: 'Another long test team name' }, scoreA: index < 7 ? 0 : null, scoreB: index < 7 ? 1 : null }));
  const setScores = [{ number: 1, scoreA: 20, scoreB: 17 }, { number: 2, scoreA: 18, scoreB: 20 }];
  Object.assign(fixture[0], { scoreA: 1, scoreB: 1, scoring: { stageKey: 'GROUP', sets: setScores } });
  fixture[1].scoring = { stageKey: 'FINAL', sets: [{ number: 1, scoreA: 25 }] };
  Object.assign(fixture[2], { scoreA: 0, scoreB: 2, scoring: {
    stageKey: 'SEMIFINAL', winnerId: 'b', sets: [{ number: 1, scoreA: 18, scoreB: 20 }, { number: 2, scoreA: 17, scoreB: 20 }],
  } });
  fixture[6].scoring = { stageKey: 'GROUP', sets: setScores };
  const additionalFixtures = [
    { matchId: 'TEST-BM', sport: 'badminton', scoreA: 30, scoreB: 29, scoring: { competitionKey: 'mens-doubles', stageKey: 'GROUP', winnerId: 'a', sets: [{ number: 1, scoreA: 30, scoreB: 29 }] } },
    { matchId: 'TEST-BX', sport: 'badminton', scoreA: 2, scoreB: 0, scoring: {
      competitionKey: 'mixed-doubles', stageKey: 'FINAL', winnerId: 'a', sets: [{ number: 1, scoreA: 21, scoreB: 17 }, { number: 2, scoreA: 21, scoreB: 19 }],
    } },
    { matchId: 'TEST-BAD-KEY', sport: 'badminton', scoring: { competitionKey: 'open' } },
    { matchId: 'TEST-CH', sport: 'chess', scoreA: 2, scoreB: 2, scoring: { stageKey: 'C1_FINAL', officialWinnerId: 'b', winnerId: 'b' } },
    { matchId: 'TEST-F', sport: 'futsal', scoreA: 2, scoreB: 2, scoring: { stageKey: 'FINAL', officialWinnerId: 'a', winnerId: 'a' } },
    ...['UPCOMING', 'LIVE', 'POSTPONED', 'CANCELLED'].map(status => ({
      matchId: 'TEST-' + status, sport: 'futsal', status, scoreA: 2, scoreB: 1, scoring: { winnerId: 'a' },
    })),
  ].map(match => ({ ...fixture[0], ...match }));
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `window.__ACOP_TEST_MATCHES__=${JSON.stringify([...fixture, ...additionalFixtures])};localStorage.setItem('acop.matches.sport','volleyball');
    const update = sessionStorage.getItem('acop.fixtureUpdate');
    if (update) Object.assign(window.__ACOP_TEST_MATCHES__[5], { scoreA: 9, status: 'FINISHED' });
  ` });
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await command('Page.navigate', { url: `${origin}matches` });
  await waitFor('document.querySelectorAll(".matches-day-selector button").length === 2');
  await evaluate('document.querySelectorAll(".matches-day-selector button")[0].click()');
  await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
  await check('Automatic scroll centers earliest simultaneous LIVE match and respects reduced motion', async () => {
    await waitFor('window.__scrolls.length > 0');

    assert.equal(await evaluate('window.__scrolls[0].options.behavior'), 'instant');
    assert.equal(await evaluate('document.querySelectorAll(".matches-match-card--live").length'), 2);
    const center = await evaluate('(() => {const r=document.querySelectorAll(".matches-list__item")[5].getBoundingClientRect();return (r.top+r.bottom)/2})()');
    const visibleCenter = await evaluate('(innerHeight + document.querySelector(".nav").getBoundingClientRect().bottom) / 2');
    assert.ok(Math.abs(center - visibleCenter) < 10, `Target center ${center}; visible center ${visibleCenter}`);
    await evaluate('document.querySelectorAll(".matches-sport-selector button")[0].click()');
    await delay(100);
    assert.equal(await evaluate('window.__scrolls.length'), 1);
    await evaluate('document.querySelectorAll(".matches-day-selector button")[1].click()');
    await waitFor('document.querySelectorAll(".matches-match-card").length === 0');
    await evaluate('document.querySelectorAll(".matches-day-selector button")[0].click()');
    await waitFor('window.__scrolls.length === 2');
  });
  await check('Controls hide down, reveal up below nav, and remain compact on mobile', async () => {
    for (const [width, height] of [[1280, 900], [768, 900], [390, 740], [320, 700]]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await delay(100);
      await evaluate('document.querySelectorAll(".matches-list__item")[5].scrollIntoView({block:"center",behavior:"instant"})');
      await delay(100);
      await evaluate('window.scrollBy({top:120,behavior:"instant"})');
      await waitFor('document.querySelector(".matches-controls").dataset.hidden === "true"');
      await delay(100);
      await evaluate('window.scrollBy({top:-80,behavior:"instant"})');
      await waitFor('document.querySelector(".matches-controls").dataset.hidden === "false"');
      await delay(200);
      assert.equal(await evaluate('Math.abs(document.querySelector(".matches-controls").getBoundingClientRect().top-document.querySelector(".nav").getBoundingClientRect().bottom)<2'), true);
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
      const controlsHeight = await evaluate('document.querySelector(".matches-controls").offsetHeight');
      assert.ok(controlsHeight < height * .4, `Controls are ${controlsHeight}px tall at ${width} × ${height}`);
      await evaluate('window.scrollBy({top:-2,behavior:"instant"})');
      await delay(50);
      assert.equal(await evaluate('document.querySelector(".matches-controls").dataset.hidden'), 'false');
      const covered = await evaluate('(() => {const panel=document.querySelector(".matches-controls").getBoundingClientRect();const card=[...document.querySelectorAll(".matches-match-card")].find(el=>{const r=el.getBoundingClientRect();return r.top < panel.bottom && r.bottom > panel.top});if(!card)return false;card.focus({preventScroll:true});return true})()');
      if (covered) {
        await waitFor('document.querySelector(".matches-controls").dataset.hidden === "true"');
      }
      await evaluate('document.activeElement.blur(); window.scrollTo({top:0,behavior:"instant"})');
      await waitFor('document.querySelector(".matches-controls").dataset.hidden === "false"');
      await evaluate('document.querySelectorAll(".matches-list__item")[5].scrollIntoView({block:"center",behavior:"instant"})');
      await delay(100);
    }
  });
  await check('Fixture cards and Battle Page fit responsive widths; captain, logo fallback, and return selection work', async () => {
    for (const width of [1280, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('[...document.querySelectorAll(".matches-match-card")].every(el => el.scrollWidth <= el.clientWidth)'), true, `Card overflow at ${width}`);
    }
    await evaluate('document.querySelectorAll(".matches-match-card")[5].click()');
    await waitFor('document.querySelector(".battle-page__scoreboard")');
    assert.equal(await evaluate('location.pathname'), '/matches/TEST05');
    assert.equal(await evaluate('document.querySelector(".matches-score").getAttribute("aria-label")'), 'Score: 0 to 1');
    assert.equal(await evaluate('document.querySelector(".matches-controls") === null'), true, 'Sticky controls must unmount with the overview');
    assert.equal(await evaluate('document.querySelector(".battle-page__captain").previousElementSibling.textContent'), 'Captain');
    await waitFor('document.querySelectorAll(".matches-team-logo--fallback").length === 4');
    for (const width of [1280, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `Battle Page overflow at ${width}`);
    }
    await evaluate('document.querySelector(".battle-page__back").click()');
    await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
    assert.match(await evaluate('document.querySelector(".matches-day-selector button[aria-pressed=true]").textContent'), /Day 1/);
  });
  await check('Background updates keep cards, focus, filters and scroll, then share the feed with the Battle Page', async () => {
    await delay(200);
    assert.equal(await evaluate('window.__feedRequests'), 1);
    await evaluate(`window.__keptCard = document.querySelector('[data-match-id=TEST05] a');
      window.__keptCard.focus({ preventScroll: true });
      window.__feedScroll = scrollY;
      window.__feedScrollCalls = window.__scrolls.length;
      window.__ACOP_TEST_ERROR__ = true;
      window.__advanceFeed(30001)`);
    await waitFor('document.querySelector(".matches-sync__warning").textContent.includes("outdated")');
    assert.equal(await evaluate('document.querySelector("[data-match-id=TEST05] a") === window.__keptCard'), true);
    await evaluate('window.__advanceFeed(30001)');
    await waitFor('window.__feedRequests === 3 && !document.querySelector(".matches-sync").textContent.includes("Updating scores")');
    assert.equal(await evaluate('document.querySelector("[data-match-id=TEST05] a") === window.__keptCard'), true);

    await evaluate(`window.__ACOP_TEST_ERROR__ = false;
      Object.assign(window.__ACOP_TEST_MATCHES__[5], { scoreA: 109, status: 'FINISHED', referee: 'Committee' });
      window.__advanceFeed(30001)`);
    await waitFor('window.__keptCard.querySelector(".matches-status--finished")');
    assert.equal(await evaluate('document.querySelector("[data-match-id=TEST05] a") === window.__keptCard && document.activeElement === window.__keptCard'), true);
    assert.equal(await evaluate('scrollY === window.__feedScroll && window.__scrolls.length === window.__feedScrollCalls'), true);
    assert.equal(await evaluate('window.__keptCard.querySelector(".matches-score").getAttribute("aria-label")'), 'Score: 109 to 1');
    assert.equal(await evaluate('window.__keptCard.querySelector(".matches-referee").textContent'), 'Referee: Committee');
    assert.match(await evaluate('document.querySelector(".matches-day-selector [aria-pressed=true]").textContent'), /Day 1/);
    assert.equal(await evaluate('document.querySelector(".matches-sport-selector [aria-pressed=true]").textContent'), 'Volleyball');
    assert.equal(await evaluate('document.querySelector(".matches-sync__warning").textContent'), '');
    assert.equal(await evaluate('window.__feedRequests'), 4);

    await evaluate('window.__keptCard.click()');
    await waitFor('document.querySelector(".battle-page__scoreboard")');
    assert.equal(await evaluate('document.querySelector(".battle-page__metadata .matches-referee").textContent'), 'Referee: Committee');
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".battle-page__metadata .matches-referee > span")).color'), 'rgb(245, 240, 229)');
    assert.equal(await evaluate('window.__feedRequests'), 4);
    await evaluate(`window.__ACOP_TEST_MATCHES__[5].scoreB = 21;
      window.__ACOP_TEST_MATCHES__[5].teamA.players[1].isCaptain = false;
      window.__advanceFeed(30001)`);
    await waitFor('document.querySelector(".battle-page__scoreboard .matches-score")?.getAttribute("aria-label") === "Score: 109 to 21"');
    assert.equal(await evaluate('location.pathname'), '/matches/TEST05');
    assert.equal(await evaluate('document.querySelector(".battle-page__captain")'), null);
    await evaluate('window.__keptSync = document.querySelector(".matches-sync time").dateTime; window.__FEED_STALE = true; window.__advanceFeed(30001)');
    await waitFor('document.querySelector(".matches-sync__warning").textContent.includes("outdated")');
    assert.equal(await evaluate('document.querySelector(".matches-sync time").dateTime'), await evaluate('window.__keptSync'));
    assert.equal(await evaluate('document.querySelector(".battle-page__scoreboard .matches-score").getAttribute("aria-label")'), 'Score: 109 to 21');
    await evaluate('window.__FEED_STALE = false; window.__ACOP_TEST_MATCHES__.splice(5, 1); window.__advanceFeed(30001)');
    await waitFor('document.querySelector(".matches-state")?.textContent.includes("Match not found")');
    assert.equal(await evaluate('document.querySelector(".matches-sync__warning").textContent'), '');
    assert.equal(await evaluate('document.querySelector(".battle-page__back").getAttribute("href")'), '/matches');
    await evaluate('window.__ACOP_TEST_ERROR__ = true; window.__advanceFeed(900000)');
    await waitFor('document.querySelector(".matches-state[role=alert]")?.textContent.includes("Match data expired")');
    assert.equal(await evaluate('document.querySelector(".battle-page__scoreboard")'), null);
    await waitFor('!document.querySelector(".matches-sync").textContent.includes("Updating scores")');
    await evaluate('window.__ACOP_TEST_ERROR__ = false; window.__advanceFeed(30001)');
    await waitFor('document.querySelector(".matches-state")?.textContent.includes("Match not found")');
  });
  await check('Direct Battle Page reload shows changed API fixture score and status', async () => {
    await command('Page.navigate', { url: `${origin}matches/TEST05` });
    await waitFor('document.querySelector(".battle-page__scoreboard")');
    await evaluate('sessionStorage.setItem("acop.fixtureUpdate", "true")');
    await command('Page.reload');
    await waitFor('document.querySelector(".matches-status--finished")');
    assert.equal(await evaluate('document.querySelector(".matches-score").getAttribute("aria-label")'), 'Score: 9 to 1');
  });
  await check('Completed sets and match winners render only where applicable', async () => {
    for (const [id, sets, winners, score, winningSide] of [
      ['TEST00', 2, 2, 'Score: 1 to 1'],
      ['TEST01', 0, 0, 'Score: 0 to 1'],
      ['TEST02', 2, 2, 'Score: 0 to 2', 1],
      ['TEST06', 0, 0, 'Score: 0 to 1'],
      ['TEST-BM', 0, 0, 'Score: 30 to 29', 0],
      ['TEST-BX', 2, 2, 'Score: 2 to 0', 0],
      ['TEST-CH', 0, 0, 'Score: 2 to 2', 1],
      ['TEST-F', 0, 0, 'Score: 2 to 2', 0],
      ...['UPCOMING', 'LIVE', 'POSTPONED', 'CANCELLED'].map(status => ['TEST-' + status, 0, 0, 'Score: 2 to 1']),
    ]) {
      await command('Page.navigate', { url: `${origin}matches/${id}` });
      await waitFor(`document.querySelector(".battle-page__header")?.textContent.includes("Match ${id}")`);
      assert.equal(await evaluate('document.querySelector(".matches-score").getAttribute("aria-label").split(". Winner:")[0]'), score);
      assert.equal(await evaluate('document.querySelectorAll(".battle-page__set").length'), sets);
      assert.equal(await evaluate('document.querySelectorAll(".battle-page__set-winner").length'), winners);
      for (const selector of ['.matches-team__name', '.matches-score__value']) {
        assert.deepEqual(await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(node => node.dataset.result ?? null)`),
          winningSide === undefined ? [null, null] : winningSide === 0 ? ['winner', 'loser'] : ['loser', 'winner']);
      }
      assert.equal(await evaluate('document.querySelectorAll(".battle-page__winner-label:not([hidden])").length'), winningSide === undefined ? 0 : 1);
    }
  });
  await check('Badminton cards use only their official category and return to it from the Battle Page', async () => {
    await command('Page.navigate', { url: `${origin}matches` });
    await waitFor('document.querySelector(".matches-day-selector button")');
    await evaluate('document.querySelector(".matches-day-selector button").click()');
    for (const [index, id] of [[3, 'TEST-BM'], [4, 'TEST-BX']]) {
      await evaluate(`document.querySelectorAll(".matches-sport-selector button")[${index}].click()`);
      await waitFor(`document.querySelector("[data-match-id=${id}]")`);
      assert.deepEqual(await evaluate('[...document.querySelectorAll("[data-match-id]")].map(el => el.dataset.matchId)'), [id]);
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-match-card .matches-score__value")].map(el => el.dataset.result)'), ['winner', 'loser']);
      await evaluate('document.querySelector(".matches-match-card").click()');
      await waitFor(`location.pathname === "/matches/${id}" && document.querySelector(".battle-page__scoreboard")`);
      await evaluate('document.querySelector(".battle-page__back").click()');
      await waitFor(`document.querySelector("[data-match-id=${id}]")`);
    }
  });
  await check('Scheduled refresh adds an official winner without remounting or resizing the card or scoreboard', async () => {
    await command('Page.navigate', { url: `${origin}matches` });
    await waitFor('document.querySelector(".matches-day-selector button")');
    await evaluate('document.querySelectorAll(".matches-sport-selector button")[5].click(); document.querySelector(".matches-day-selector button").click()');
    await waitFor('document.querySelector("[data-match-id=TEST-CH] .matches-score__value[data-result=winner]")');
    for (const width of [1280, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
    }
    await evaluate(`window.__card = document.querySelector("[data-match-id=TEST-CH] a");
      window.__cardHeight = window.__card.offsetHeight;
      window.__chess = window.__ACOP_TEST_MATCHES__.find(m => m.matchId === "TEST-CH");
      window.__chess.scoring = { stageKey: "C1_FINAL", winnerUnresolved: true };
      window.__advanceFeed(31000)`);
    await waitFor('!window.__card.querySelector("[data-result]")');
    assert.ok(await evaluate('window.__card === document.querySelector("[data-match-id=TEST-CH] a") && window.__card.offsetHeight === window.__cardHeight'));
    await evaluate('window.__card.click()');
    await waitFor('document.querySelector(".battle-page__scoreboard")');
    await evaluate(`window.__board = document.querySelector(".battle-page__scoreboard");
      window.__boardHeight = window.__board.offsetHeight;
      window.__chess.scoring = { stageKey: "C1_FINAL", officialWinnerId: "a", winnerId: "a" };
      window.__advanceFeed(31000)`);
    await waitFor('document.querySelector(".battle-page__winner-label:not([hidden])")');
    assert.ok(await evaluate('window.__board === document.querySelector(".battle-page__scoreboard") && window.__board.offsetHeight === window.__boardHeight'));
    assert.match(await evaluate('window.__board.querySelector(".matches-score").getAttribute("aria-label")'), /Score: 2 to 2\. Winner: Very long/);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  });
  await check('Knockouts group real rounds from both days and share the match feed across tabs', async () => {
    const cases = [
      ['volleyball', 'open', 'QUARTERFINAL', 'UPCOMING'],
      ['volleyball', 'open', 'QUARTERFINAL', 'LIVE'],
      ['volleyball', 'open', 'THIRD_PLACE', 'POSTPONED'],
      ['basketball', 'open', 'FINAL', 'FINISHED'],
      ['futsal', 'open', 'SEMIFINAL', 'CANCELLED'],
      ['badminton', 'mens-doubles', 'SEMIFINAL', 'FINISHED'],
      ['chess', 'open', 'C2_SEMIFINAL', 'UPCOMING'],
      ['chess', 'open', 'C2_FINAL', 'UPCOMING'],
    ].map(([sport, competitionKey, stageKey, status], index) => ({
      ...fixture[0], sport, status, matchId: `KO-${index}`, day: 2, scheduledAt: '2026-12-06T09:00:00+01:00',
      teamA: { id: 'a', name: 'TBD – Group A qualifier' },
      scoreA: status === 'FINISHED' || status === 'LIVE' ? (sport === 'basketball' ? 110 : 2) : null,
      scoreB: status === 'FINISHED' || status === 'LIVE' ? (sport === 'basketball' ? 108 : 1) : null,
      scoring: { competitionKey, stageKey, winnerId: 'a' },
      ...(index === 5 && { referees: [
        'Long tournament referee team ' + 'Unbroken'.repeat(12),
        'Another long tournament referee team ' + 'Unbroken'.repeat(12),
      ] }),
    }));
    await command('Page.navigate', { url: `${origin}matches` });
    // The initial volleyball fixtures are on day one, even after the event.
    await waitFor('document.querySelector(".matches-day-selector button")');
    await evaluate('document.querySelector(".matches-day-selector button").click()');
    await waitFor('document.querySelector(".matches-match-card")');
    await evaluate(`window.__ACOP_TEST_MATCHES__.push(...${JSON.stringify(cases)});
      window.__advanceFeed(31000); document.querySelector("#matches-tab-knockouts").click()`);
    await waitFor('document.querySelector("[data-match-id=KO-0]")');
    assert.equal(await evaluate(`Boolean(document.querySelector('[aria-label="Tournament day"]'))`), false);
    assert.match(await evaluate('document.querySelector("[data-match-id=KO-0]").textContent'), /TBD – Group A qualifier.*6 Dec.*09:00.*UPCOMING/);
    assert.deepEqual(await evaluate(`(() => {
      const [court, dateTime, referee] = document.querySelector("[data-match-id=KO-0] .matches-match-card__meta").children;
      return [court.textContent, [...dateTime.children].map(el => el.textContent), referee.textContent];
    })()`), ['Test court', ['6 Dec', '09:00'], 'Referee: Undetermined']);
    assert.equal(await evaluate('document.querySelector("[data-match-id=KO-0] .matches-score__value").textContent'), '–');
    assert.equal(await evaluate('document.querySelector("[data-match-id=KO-1] [data-result]")'), null);
    assert.match(await evaluate('document.querySelector("[data-match-id=KO-2] .matches-status").textContent'), /POSTPONED/);
    await evaluate('window.__beforeToggle = window.__feedRequests; document.querySelector("#matches-tab-list").click()');
    await waitFor('document.querySelector("#matches-tab-list[aria-selected=true]")');
    await evaluate('document.querySelector("#matches-tab-knockouts").click()');
    await waitFor('document.querySelector("[data-match-id=KO-0]")');
    assert.equal(await evaluate('window.__feedRequests'), await evaluate('window.__beforeToggle'));
    const expected = [
      ['Quarterfinals', 'Semifinals', 'Third Place', 'Grand Final'],
      ['Grand Final'], ['Semifinals', 'Grand Final'], ['Semifinals'], ['Grand Final'],
      ['Grand Final', 'Semifinals', 'Grand Final'],
    ];
    for (const width of [1280, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const [index, headings] of expected.entries()) {
        await evaluate(`document.querySelectorAll(".matches-sport-selector button")[${index}].click()`);
        await waitFor(`document.querySelectorAll(".matches-knockouts__round").length === ${headings.length}`);
        assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-knockouts__round > :is(h3,h4)")].map(el => el.textContent)'), headings);
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".matches-match-card")].every(card => card.scrollWidth <= card.clientWidth + 1)'));
        assert.ok(await evaluate(`[...document.querySelectorAll(".matches-knockouts .matches-match-card__meta")].every(meta => {
          const [court, dateTime, referee] = meta.children;
          const [icon, label] = referee.children;
          const box = el => el.getBoundingClientRect();
          const center = el => (box(el).left + box(el).right) / 2;
          const card = meta.closest(".matches-match-card");
          return getComputedStyle(label).color === getComputedStyle(court).color &&
            [court, dateTime, referee].every(row => Math.abs(center(row) - center(card)) <= 1) &&
            box(court).bottom < box(dateTime).top && box(dateTime).bottom < box(referee).top &&
            box(dateTime.firstElementChild).right < box(dateTime.lastElementChild).left &&
            Math.abs(box(label).top - box(icon).top) <= 1 && box(label).right <= box(meta).right + 1;
        })`), `Referee metadata at ${width}px, competition ${index}`);
        if (index === 3) {
          assert.equal(await evaluate('document.querySelector("[data-match-id=KO-5] .matches-referee").textContent'), `Referees: ${cases[5].referees.join(' & ')}`);
        }
      }
    }
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".matches-knockouts__division > h3")].map(el => el.textContent)'), ['C1 Championship', 'C2 Community']);
    assert.equal(await evaluate('document.querySelector("[data-match-id=TEST-CH] .matches-referee").textContent'), 'Referee: Committee');
    assert.match(await evaluate('document.querySelector("[data-match-id=TEST-CH] .matches-match-card--featured .matches-score").ariaLabel'), /Score: 2 to 2.*Winner/);
    await evaluate('document.querySelector("[data-match-id=TEST-CH] a").click()');
    await waitFor('document.querySelector(".battle-page__scoreboard")');
    assert.ok(await evaluate(`(() => {
      const meta = document.querySelector(".battle-page__metadata");
      const [icon, label] = meta.querySelector(".matches-referee").children;
      return getComputedStyle(label).color === getComputedStyle(meta.firstElementChild).color &&
        getComputedStyle(icon).color === getComputedStyle(meta.firstElementChild.firstElementChild).color &&
        Math.abs(label.getBoundingClientRect().top - icon.getBoundingClientRect().top) <= 1;
    })()`));
    await evaluate('document.querySelector(".battle-page__back").click()');
    await waitFor('document.querySelector("#matches-tab-knockouts[aria-selected=true]") && document.querySelector("[data-match-id=TEST-CH]")');
    assert.equal(await evaluate('document.querySelector(".matches-sport-selector [aria-pressed=true]").textContent'), 'Chess');
    await evaluate(`window.__knockoutCard = document.querySelector("[data-match-id=KO-7]");
      window.__ACOP_TEST_ERROR__ = true; window.__advanceFeed(31000)`);
    await waitFor('document.querySelector(".matches-sync__warning")?.textContent.length > 0');
    assert.equal(await evaluate('window.__knockoutCard === document.querySelector("[data-match-id=KO-7]")'), true);
    await evaluate(`window.__ACOP_TEST_ERROR__ = false;
      Object.assign(window.__ACOP_TEST_MATCHES__.find(match => match.matchId === "KO-7"), {
        status: "FINISHED", scoreA: 2.5, scoreB: 1.5, teamA: { id: "a", name: "Assigned qualifier" }
      });
      window.__advanceFeed(31000)`);
    await waitFor('window.__knockoutCard.querySelector(".matches-score").ariaLabel.includes("Score: 2.5 to 1.5. Winner: Assigned qualifier")');
    assert.equal(await evaluate('document.querySelector(".matches-sync__warning").textContent'), '');
  });
  await check('Schedule columns stay aligned and long referee names wrap without touching badges', async () => {
    const statuses = ['UPCOMING', 'LIVE', 'FINISHED', 'POSTPONED', 'CANCELLED'];
    const rows = statuses.map((status, index) => ({
      ...fixture[0], matchId: `LAYOUT-${index}`, sport: 'badminton', status,
      teamA: { id: 'a', name: index % 2 ? 'North Rhine Warriors A' : 'Nasi Lemak Nasi Goreng' },
      teamB: { id: 'b', name: index % 2 ? 'Nasi Lemak Nasi Goreng' : 'North Rhine Warriors B' },
      scoreA: status === 'FINISHED' ? 30 : null, scoreB: status === 'FINISHED' ? 29 : null,
      scoring: { competitionKey: 'mens-doubles', stageKey: 'GROUP' },
      ...(index === 0 ? { referee: 'Committee' } : index === 1 ? { referee: 'Undetermined' } :
        { referees: ['North Rhine Warriors A and Supporters', 'Nasi Lemak Nasi Goreng Tournament Officials'] }),
    }));
    await evaluate(`window.__ACOP_TEST_MATCHES__.push(...${JSON.stringify(rows)}); window.__advanceFeed(31000)`);
    await evaluate('document.querySelector("#matches-tab-list").click(); document.querySelectorAll(".matches-sport-selector button")[3].click()');
    await waitFor('document.querySelector(".matches-day-selector button")');
    await evaluate('document.querySelector(".matches-day-selector button").click()');
    await waitFor('document.querySelectorAll("[data-match-id^=LAYOUT-]").length === 5');
    for (const width of [1920, 1536, 1440, 1280, 1024, 768, 390, 320]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      const layout = await evaluate(`[...document.querySelectorAll("[data-match-id^=LAYOUT-] a")].map(card => {
        const box = el => el.getBoundingClientRect();
        const cardBox = box(card);
        const meta = card.querySelector(".matches-match-card__meta");
        const [date, time] = meta.querySelectorAll("time");
        const status = card.querySelector(".matches-status");
        const chevron = card.querySelector(":scope > .icon");
        const referee = meta.querySelector(".matches-referee");
        const [whistle, name] = referee.children;
        const overlap = (a,b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const score = box(card.querySelector(".matches-score"));
        return {
          lefts: [meta.firstElementChild, date, time].map(el => box(el).left),
          scoreCenter: (score.left + score.right) / 2,
          statusCenter: (box(status).left + box(status).right) / 2,
          status: status.textContent.trim().replace(/^● /, ""),
          wraps: box(name).height > 22,
          whistleAligned: Math.abs(box(whistle).top - box(name).top) <= 1,
          fits: card.scrollWidth <= card.clientWidth + 1 && box(name).right <= box(meta).right + 1 &&
            [date, time, name].every(el => box(el).right <= cardBox.right && !overlap(box(el), box(status)) &&
              (getComputedStyle(chevron).display === "none" || !overlap(box(el), box(chevron)))),
        };
      })`);
      assert.deepEqual(layout.map(card => card.status), statuses, `${width}px`);
      assert.ok(layout.every(card => card.fits && card.whistleAligned), `${width}px: ${JSON.stringify(layout)}`);
      assert.ok(layout[2].wraps || width === 768 || width === 1024, `Referee text should wrap at ${width}px`);
      if (width > 1060) {
        assert.ok(layout.every(card => card.lefts.every((left, index) => Math.abs(left - layout[0].lefts[index]) <= 1) &&
          Math.abs(card.scoreCenter - layout[0].scoreCenter) <= 1 &&
          Math.abs(card.statusCenter - layout[0].statusCenter) <= 1), `Columns shifted at ${width}px: ${JSON.stringify(layout)}`);
      }
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, `${width}px`);
    }
  });
  await check('Provider failure presents a retry that recovers', async () => {
    await command('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__ACOP_TEST_ERROR__ = true;' });
    await command('Page.navigate', { url: `${origin}matches` });
    await waitFor('document.querySelector(".matches-state")?.textContent.includes("Loading")');
    await evaluate('document.querySelector("#matches-tab-knockouts").click()');
    await waitFor('document.querySelector(".matches-state[role=alert]")');
    assert.match(await evaluate('document.querySelector(".matches-state").textContent'), /Unable to load the schedule/);
    await evaluate('window.__ACOP_TEST_ERROR__ = false; document.querySelector(".matches-retry").click(); window.__advanceFeed(10001)');
    await waitFor('document.querySelector(".matches-knockouts")');
    await evaluate('document.querySelector("#matches-tab-list").click()');
    await waitFor('document.querySelectorAll(".matches-day-selector button").length === 2');
    await evaluate('document.querySelector(".matches-sport-selector button").click(); document.querySelector(".matches-day-selector button").click()');
    await waitFor('document.querySelectorAll(".matches-match-card").length === 10');
  });
  }
  console.log(`${checks} ${useMockMode ? 'mock-mode ' : ''}browser checks passed.`);
} finally {
  // Tear down only resources created by this run, including its temporary profile.
  socket?.close();
  browser.kill();
  if (useProductionBuild) await new Promise(resolve => server.httpServer.close(resolve));
  else await server.close();
  await delay(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
