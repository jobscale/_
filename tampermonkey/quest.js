// ==UserScript==
// @name         Navy Quest
// @namespace    http://tampermonkey.net/
// @version      2026-10-09
// @description  try to take over the world!
// @author       jobscale
// @match        http://127.0.0.1:3000/*
// @match        https://navy.quest/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=navy.quest
// @grant        none
// ==/UserScript==

(async () => {
  const { logger } = await import('https://esm.sh/@jobscale/create-logger');
  const { indexStore } = await import('https://esm.sh/@jobscale/web-storage');
  const { createTimezone, formatDuration } = await import('https://esm.sh/@jobscale/timestamp');

  const formatTimestamp = createTimezone({ timeZone: 'Europe/Paris' });
  const AllianceId = '21';
  const Alliance = `https://navy.quest/ally.php?b=${AllianceId}`;
  const IntervalMinute = 6; // interval minutes

  const chunkByUnit = (arr, size) => arr.reduce((acc, _, i) => {
    if (i % size === 0) acc.push(arr.slice(i, i + size));
    return acc;
  }, []);

  const opts = {
    setup: [{}, {
      fn: ctx => {
        ctx.strokeStyle = 'black';
        ctx.setLineDash([]);
      },
    }, {}, {
      fn: ctx => {
        ctx.strokeStyle = 'white';
        ctx.setLineDash([]);
      },
    }],
    current: 0,
  };

  const app = {
    style: `/* Custom Style */
.time {
  position: fixed;
  right: 1em;
  bottom: 1em;
  padding: 0.3em;
  z-index: 1000001;
  font-family: Tahoma;
  font-size: 2.2rem;
  pointer-events: none;
}
.outlined-text {
  color: white;
  font-weight: bold;
  -webkit-text-stroke: 1px black;
  text-shadow:
    0 0 2px black,
    1px 1px 2px black,
  -1px 1px 2px black,
    1px -1px 2px black,
  -1px -1px 2px black;
}
#custom-canvas {
  position: fixed;
  top: 0;
  left: 0;
  background-color: transparent;
  pointer-events: none;
  z-index: 100;
}
.honeycomb-white {
  background-color: rgba(0, 0, 0, 0.3) !important;
}
`,

    createTime() {
      const style = document.createElement('style');
      style.innerText = app.style;
      document.head.append(style);

      const div = document.createElement('div');
      div.classList.add('time');
      div.classList.add('outlined-text');
      document.body.append(div);

      const loop = () => {
        [, div.textContent] = formatTimestamp({ tz: false }).split(' ');
        setTimeout(loop, 1_000 - Date.now() % 1_000);
      };
      loop();
    },

    resizeCanvas(canvas) {
      if (app.timeout) clearTimeout(app.timeout);
      app.timeout = setTimeout(() => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        app.drawCanvas(canvas);
      }, 1_000);
    },

    drawCanvas(canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      canvas.classList.remove('honeycomb-white');
      const { fn } = opts.setup[opts.current];
      if (!fn) return;
      if (opts.current === 3) {
        canvas.classList.add('honeycomb-white');
      }

      const radius = 70;
      const gridRadius = { x: 79, y: 85 };
      const spacing = gridRadius.x - radius;

      // drawHexagon
      const verticalStep = gridRadius.y * 1.5; // step Y
      const horizontalStep = gridRadius.x * Math.sqrt(3) - spacing; // step X

      const drawHexagon = ({ cx, cy, row, col }) => {
        ctx.beginPath();
        ctx.lineWidth = 1;
        ctx.shadowColor = 'transparent';
        fn(ctx);
        if (row % 7 === 4 && col % 2 || col % 14 === 1) {
          ctx.shadowColor = 'red';
          ctx.shadowBlur = 5;
        }
        for (let i = 0; i < 6; i++) {
          const angle = Math.PI / 3 * i; // flat-topped
          const x = cx + radius * Math.cos(angle);
          const y = cy + radius * Math.sin(angle) * 0.8;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      };

      const hexQueue = [];

      const begin = { x: -24, y: 28 };
      for (let row = 0; row < canvas.height / verticalStep + 2; row++) {
        for (let col = 0; col < canvas.width / horizontalStep + 2; col++) {
          const offsetY = col % 2 === 0 ? 0 : verticalStep / 2;
          const cx = col * horizontalStep + begin.x;
          const cy = row * verticalStep + offsetY + begin.y;
          hexQueue.push({ cx, cy, row, col });
        }
      }

      const drawNext = () => {
        for (let i = 10; i; i--) {
          if (!hexQueue.length) return;
          drawHexagon(hexQueue.shift());
        }
        requestAnimationFrame(drawNext);
      };

      requestAnimationFrame(drawNext);
    },

    createCanvas() {
      // Create canvas
      const canvas = document.createElement('canvas');
      canvas.id = 'custom-canvas';
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      document.body.append(canvas);

      window.addEventListener('resize', () => app.resizeCanvas(canvas));
      document.addEventListener('keydown', event => app.keydown(event));
    },

    postSlack(body, opt = { amount: 2 }) {
      const url = 'https://jsx.jp/api/slack';
      const options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      };
      return fetch(url, options).catch(e => {
        logger.warn(e.cause, e.message);
        if (!opt.amount) throw e;
        opt.amount--;
        return new Promise(resolve => { setTimeout(resolve, 16_000); })
        .then(() => app.postSlack(body, opt));
      });
    },

    async questReport() {
      const query = new URLSearchParams(location.search);
      if (query.get('go') !== 'report') return;
      document.querySelector('a[href^="gold?b=3&"]')?.click();
    },

    async checkEnemy(item) {
      const before = JSON.parse(await indexStore.getItem('player') || '{}');
      await indexStore.setItem('player', JSON.stringify({ ...before, ...item }));
      return before.point && before.point > item.point;
    },

    async onlineUsers(interval = 10) {
      const area = document.querySelector('table.allyprofil');
      if (!area) return;
      const table = {
        name: [...area.querySelectorAll('td:nth-child(2)')],
        mail: [...area.querySelectorAll('td:nth-child(1)')],
        point: [...area.querySelectorAll('td:nth-child(3)')],
        online: [...area.querySelectorAll('td:nth-child(6)')],
      };

      const data = table.name.map((_, i) => {
        const item = {
          name: table.name[i].textContent.trim(),
          mail: table.mail[i].querySelector('a'),
          point: Number.parseInt(table.point[i].textContent.trim().replace(/[.]/g, ''), 10),
          online: table.online[i].textContent.trim(),
        };
        return item;
      }).slice(1);
      const player = data.find(item => !item.mail);
      const emergency = await app.checkEnemy(player);
      if (emergency) {
        location.href = 'https://navy.quest/gold?go=report';
        return;
      }
      const users = data.filter(item => {
        if (!item.mail) return false;
        if (item.point < 35000) return false;
        if (item.online === 'On') return true;
        if (item.online.match('h')) return false;
        const num = Number.parseInt(item.online.match(/>(\d+)min/)?.[1], 10);
        if (num < interval) return true;
        return false;
      });
      const names = users.map(item => item.name).join(' ');
      const saveNames = await indexStore.getItem('names');
      if (saveNames !== names) {
        await indexStore.setItem('names', names);
      }
      const before = saveNames?.split(' ').filter(Boolean).length ?? 0;
      const after = names.split(' ').filter(Boolean).length;
      if (before < after) {
        const member = users.length;
        const online = users.map(item => {
          const point = Math.floor(item.point / 10000).toLocaleString();
          const text = `${item.name.padStart(15)} ${point.padStart(8)} ${item.online.padStart(8)}`;
          return text;
        });
        online.unshift(`Online: ${member}`);
        const block = {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: ['```', ...online, '```'].join('\n') },
          ],
        };
        const text = users.map(item => {
          const point = Math.floor(item.point / 10000).toLocaleString();
          return `${item.name} (${point})`;
        }).join(' \n');
        app.postSlack({
          channel: '#quest',
          icon_emoji: ':video_game:',
          username: 'Online Navy Quest',
          text,
          blocks: [block],
        }).catch(e => logger.warn(e.message));
      }
    },

    async battleReport() {
      if (location.protocol !== 'https:') {
        logger.warn('Insecure protocol, skip battle report');
        return false;
      }
      const search = new URLSearchParams(location.search);
      if (search.get('b') !== '3') {
        logger.info('Not a battle report, skip...');
        return false;
      }
      const name = 'BLACKD';
      if (!search.get('o3')?.endsWith(name)) {
        logger.info(`Not a battle report for ${name}, skip...`);
        return false;
      }
      const reportList = [...document.querySelectorAll('table table tr:nth-child(1) td')]
      .map(el => el.textContent.trim()).filter(Boolean).reverse();
      const report = chunkByUnit(reportList, 2).map(pair => pair.join(' ')).join('\n');
      if (!report) {
        logger.warn('Battle report not found, retrying...');
        setTimeout(() => {
          document.querySelector('a[href^="gold?b=3&"]')?.click();
        }, 10_000);
        return false;
      }
      logger.info({ report, ts: formatTimestamp() });
      const known = await indexStore.getItem('report');
      if (known !== report) {
        await indexStore.setItem('report', report);
        const block = {
          type: 'section',
          fields: [
            { type: 'mrkdwn', text: ['```', report, '```'].join('\n') },
          ],
        };
        app.postSlack({
          channel: '#quest',
          icon_emoji: ':video_game:',
          username: 'Alert Navy Quest',
          text: report,
          blocks: [block],
        }).catch(e => logger.warn(e.message));
      }
      setTimeout(() => { location.href = Alliance; }, 120_000);
      return true;
    },

    async highlight() {
      const ally = document.querySelector('table td:nth-child(2) table');
      if (!ally) return;
      logger.info('Highlighting leader co-leaders...');
      const member = document.querySelector('table table');
      const users = [...member.querySelectorAll('tr')].map(tr => [tr, ...tr.querySelectorAll('td')]);
      users.forEach(v => {
        const leader = [8, 9, 10].find(num => /leader|co-leader/i.test(v[num]?.textContent));
        if (!leader) return;
        v[0].style.backgroundColor = 'rgba(255, 0, 0, 0.2)';
      });
    },

    async watchOnline() {
      if (location.protocol !== 'https:') {
        logger.warn('Insecure protocol, skip battle report');
        return;
      }
      if (!location.href.includes('ally')) return;
      app.highlight();
      const search = new URLSearchParams(location.search);
      if (search.get('b') !== AllianceId) return;
      app.refreshTime = new Date();
      app.refreshTime.setMinutes(app.refreshTime.getMinutes() + IntervalMinute);
      await app.onlineUsers(3);

      const span = document.createElement('span');
      span.classList.add('time');
      span.classList.add('outlined-text');
      span.style.bottom = '3em';
      document.body.append(span);

      const countDown = () => {
        if (app.refreshTime < new Date()) location.reload();
        const duration = formatDuration(app.refreshTime);
        if (app.refreshTime % 60_000 === 0) logger.info(`Next refresh in ${duration}`);
        span.textContent = `${duration} refresh`;
        setTimeout(() => countDown(), 1_000 - Date.now() % 1_000);
      };
      countDown();
    },

    isTypingContext(target) {
      const { tagName, type, isContentEditable } = target;
      const tag = tagName.toLowerCase();
      return isContentEditable || tag === 'textarea'
      || tag === 'input' && !['button', 'submit'].includes(type);
    },

    keydown(event) {
      if (app.isTypingContext(event.target)) return;

      const key = {
        left: ['h', 'H', 'Left', 'ArrowLeft'],
        up: ['j', 'J', 'Up', 'ArrowUp'],
        down: ['k', 'K', 'Down', 'ArrowDown'],
        right: ['l', 'L', 'Right', 'ArrowRight'],
        white: ['u', 'U'],
        black: ['i', 'I'],
        toggle: ['o', 'O'],
      };
      key.move = [...key.left, ...key.up, ...key.down, ...key.right];
      key.honeycomb = [...key.white, ...key.black, ...key.toggle];
      key.all = [...key.move, ...key.honeycomb];

      if (!key.all.includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();

      if (key.honeycomb.includes(event.key)) {
        if (opts.busy) return;
        opts.busy = true;
        setTimeout(() => { delete opts.busy; }, 500);

        if (key.white.includes(event.key)) opts.current = opts.current === 3 ? 0 : 3;
        else if (key.black.includes(event.key)) opts.current = opts.current === 1 ? 0 : 1;
        else if (key.toggle.includes(event.key)) opts.current = (opts.current + 1) % opts.setup.length;
      } else if (key.move.includes(event.key)) {
        // Hint:
        // (Qa = VR * Vg - Tw - 1400),
        // (Dx = Ph * Wi - OE - 400),
        // Jr = 1,

        const mini = { x: 'Qa', y: 'Dx', dirty: 'Jr' };
        if (!globalThis[mini.x] || !globalThis[mini.y]) {
          logger.warn('Mini position not found');
          return;
        }
        const quest = new Proxy({}, {
          get(_, prop) {
            if (prop === 'x') return globalThis[mini.x];
            if (prop === 'y') return globalThis[mini.y];
            if (prop === 'dirty') return globalThis[mini.dirty];
            return undefined;
          },
          set(_, prop, value) {
            if (prop === 'x') globalThis[mini.x] = value;
            else if (prop === 'y') globalThis[mini.y] = value;
            else if (prop === 'dirty') globalThis[mini.dirty] = value;
            return true;
          },
        });
        // h left
        if (key.left.includes(event.key)) { quest.x -= 8; quest.dirty = 1; }
        // j up
        else if (key.up.includes(event.key)) { quest.y -= 8; quest.dirty = 1; }
        // k down
        else if (key.down.includes(event.key)) { quest.y += 8; quest.dirty = 1; }
        // l right
        else if (key.right.includes(event.key)) { quest.x += 8; quest.dirty = 1; }
        else return;
      }

      const canvas = document.querySelector('#custom-canvas');
      if (canvas) app.drawCanvas(canvas);
    },

    main() {
      setTimeout(() => app.createTime(), 1300);
      setTimeout(() => app.createCanvas(), 2200);
      setTimeout(() => app.watchOnline(), 3400);
      setTimeout(() => app.questReport(), 3800);
      setTimeout(() => app.battleReport(), 3800);
    },
  };

  const provider = {
    action() {
      if (provider.once) return;
      provider.once = true;
      provider.observer.disconnect();
      app.main();
    },

    handler() {
      clearTimeout(provider.id);
      provider.id = setTimeout(provider.action, 500);
    },

    async start() {
      provider.id = setTimeout(provider.handler, 500);
      provider.observer = new MutationObserver(provider.handler);
      provider.observer.observe(document.body, { attributes: true, childList: true, subtree: true });
    },
  };

  setTimeout(() => provider.start(), 0);
})();
