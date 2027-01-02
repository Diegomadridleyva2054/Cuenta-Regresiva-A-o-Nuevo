// Planeta ortográfico en Canvas 2D. Sustituye el bloque `const Planet = (() => {...})();` de index.html.
// Usa globals de index.html: $, h, setText, Store, Countdown, t, toast, cityName, lang, fmtOffset, zoneOffset, worldZones, coords (interna).
const Planet = (() => {
  const TILT = (18 * Math.PI) / 180;            // inclinación de la vista
  const DEG = Math.PI / 180, RAD = 180 / Math.PI;
  const TEX_W = 1024, TEX_H = 512;              // resolución de muestreo de la textura
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const debugSun = new URLSearchParams(location.search).get('debug') === 'sol';
  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const clocks = new Map(), mids = new Map();
  const tex = new Image();
  const globe = () => $('#dingoGlobe');
  const isLive = () => onScreen && !document.hidden;
  let texData = null, N = 0, ctx = null, frameImg = null, disc = null;
  let lamDeg, rowArr, sinPhi, cosPhi, cosLam, sinLam, shadeArr;
  let lon0 = -20, target = null, spin = 0, last = 0, lastMove = 0, dragging = false, moved = 0, lastX = 0;
  let drawnLon = NaN, drawnSun = NaN, placedLon = NaN;
  let markers = [], order = [], rowsKey = '', selected = null;
  let me = null, meEl = null, sunMin = null, running = false, onScreen = false;

  // Polígonos groseros (lon, lat) para el mapa de respaldo si la foto no carga.
  const LAND = [
    [[-168,66],[-162,70],[-140,70],[-120,70],[-95,72],[-82,69],[-62,60],[-56,52],[-66,45],[-76,38],[-81,31],[-80,25],[-83,29],[-90,30],[-97,26],[-97,19],[-91,18],[-87,21],[-83,15],[-83,9],[-79,9],[-86,13],[-92,15],[-97,16],[-105,20],[-110,24],[-112,30],[-117,32],[-124,40],[-124,48],[-130,55],[-140,60],[-150,60],[-165,60]],
    [[-77,8],[-72,12],[-62,11],[-52,5],[-35,-5],[-39,-13],[-41,-22],[-48,-26],[-58,-35],[-65,-41],[-68,-50],[-74,-52],[-74,-42],[-72,-30],[-70,-18],[-76,-14],[-81,-5],[-80,0]],
    [[-17,21],[-17,15],[-13,9],[-8,4],[1,6],[9,4],[9,-1],[12,-6],[13,-12],[12,-18],[15,-27],[18,-34],[26,-34],[32,-28],[35,-20],[40,-15],[40,-2],[44,6],[51,12],[43,12],[39,16],[37,21],[33,27],[32,30],[30,31],[20,32],[11,37],[10,34],[3,37],[-2,35],[-6,36],[-10,30]],
    [[-9,43],[-1,44],[-4,48],[2,51],[8,54],[10,57],[12,54],[20,55],[22,60],[30,60],[23,66],[20,70],[28,71],[40,67],[45,68],[60,69],[70,73],[80,73],[100,78],[112,74],[130,72],[150,71],[170,70],[180,66],[178,63],[163,60],[156,51],[142,54],[136,44],[130,42],[129,35],[126,35],[126,38],[121,39],[122,31],[119,25],[110,21],[106,17],[109,12],[105,9],[101,13],[99,8],[98,15],[94,17],[91,22],[87,21],[80,15],[77,8],[73,17],[72,21],[68,23],[57,25],[56,27],[50,30],[48,30],[56,24],[59,22],[52,17],[43,13],[39,21],[35,28],[34,31],[36,36],[30,36],[27,37],[26,40],[23,38],[22,37],[21,41],[19,42],[13,45],[12,44],[16,38],[12,42],[9,44],[3,43],[0,39],[-2,37],[-5,36],[-9,37]],
    [[114,-22],[122,-18],[129,-15],[136,-12],[137,-16],[142,-11],[146,-19],[153,-26],[150,-37],[141,-38],[135,-34],[131,-31],[115,-34],[113,-26]],
    [[-5,50],[1,51],[-1,55],[-3,58],[-6,56]],
    [[44,-25],[47,-25],[50,-15],[49,-12],[44,-16]],
    [[130,31],[135,34],[140,36],[142,40],[141,45],[144,44],[140,41],[137,37],[132,35]],
    [[109,1],[117,7],[119,1],[116,-4],[110,-3]],
  ];
  const ICE = [
    [[-73,78],[-60,82],[-30,83],[-20,80],[-20,70],[-30,68],[-42,60],[-50,64],[-55,70]],
    [[-180,-70],[-120,-72],[-60,-65],[0,-70],[60,-67],[120,-66],[180,-70],[180,-90],[-180,-90]],
  ];

  const coords = (id) => {
    if (PLACES[id]) return { lat: PLACES[id][0], lon: PLACES[id][1], approx: false };
    const ex = Store.data.worldExtra.find((z) => z.id === id);
    if (ex && Number.isFinite(ex.lat)) return { lat: ex.lat, lon: ex.lon, approx: false };
    return { lat: 15, lon: (zoneOffset(Date.now(), id) / 60) * 15, approx: true };   // sin coordenadas: banda de longitud, no punto
  };
  const clockFor = (id) => {
    const key = `${lang()}|${id}`;
    if (!clocks.has(key)) clocks.set(key, new Intl.DateTimeFormat(lang(), { timeZone: id, hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    return clocks.get(key);
  };
  // Proyección ortográfica de radio 1 centrada en lon0. z > 0 = cara visible.
  const project = (lat, lon) => {
    const phi = (lat * DEG), lam = ((lon - lon0) * DEG);
    const c0 = Math.cos(TILT), s0 = Math.sin(TILT);
    const py = Math.sin(phi), px = Math.cos(phi) * Math.sin(lam), pz = Math.cos(phi) * Math.cos(lam);
    return { x: px, y: -(c0 * py - s0 * pz), z: s0 * py + c0 * pz };
  };
  // Distancia ortodrómica (Haversine) en km. Todo local: nada sale del navegador.
  const haversineKm = (a, b) => {
    const s = Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));   // 2 × 6371 km
  };
  // Sol aproximado: declinación y longitud subsolar (ecuación del tiempo incluida; error típico < 1°).
  function sun(now) {
    const base = new Date(now);
    const tt = sunMin === null ? now : Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()) + sunMin * 6e4;
    const u = new Date(tt);
    const doy = Math.floor((tt - Date.UTC(u.getUTCFullYear(), 0, 1)) / 864e5) + 1;
    const B = (2 * Math.PI * (doy - 81)) / 365;
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);   // minutos
    const dec = 23.44 * DEG * Math.sin(B);
    const utcH = u.getUTCHours() + u.getUTCMinutes() / 60;
    return { sinD: Math.sin(dec), cosD: Math.cos(dec), lonS: (12 - utcH - eot / 60) * 15 * DEG, key: Math.floor(tt / 6e4) };
  }
  // Inversa precalculada para los píxeles del disco. Solo se recalcula si cambia N.
  function buildMap() {
    const n2 = N * N, c0 = Math.cos(TILT), s0 = Math.sin(TILT);
    lamDeg = new Float32Array(n2); rowArr = new Uint16Array(n2); sinPhi = new Float32Array(n2); cosPhi = new Float32Array(n2);
    cosLam = new Float32Array(n2); sinLam = new Float32Array(n2); shadeArr = new Float32Array(n2);
    const list = new Uint32Array(n2); let cnt = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * 2 - 1, b = ((j + 0.5) / N) * 2 - 1, r2 = a * a + b * b;
      if (r2 > 1) continue;
      const k = j * N + i, zp = Math.sqrt(1 - r2), yp = -b;
      const py = c0 * yp + s0 * zp, pz = -s0 * yp + c0 * zp;
      const phi = Math.asin(Math.max(-1, Math.min(1, py))), lam = Math.atan2(a, pz);
      lamDeg[k] = lam * RAD;
      rowArr[k] = Math.min(TEX_H - 1, Math.floor(((90 - phi * RAD) / 180) * TEX_H));
      sinPhi[k] = Math.sin(phi); cosPhi[k] = Math.cos(phi);
      cosLam[k] = Math.cos(lam); sinLam[k] = Math.sin(lam);
      shadeArr[k] = 0.42 + 0.58 * Math.pow(zp, 0.55);
      list[cnt++] = k;
    }
    disc = list.slice(0, cnt);
  }
  function setTexture(src) {
    const off = document.createElement('canvas');
    off.width = TEX_W; off.height = TEX_H;
    const oc = off.getContext('2d', { willReadFrequently: true });
    oc.imageSmoothingQuality = 'high';
    oc.drawImage(src, 0, 0, TEX_W, TEX_H);
    texData = oc.getImageData(0, 0, TEX_W, TEX_H).data;
    drawnLon = NaN;
  }
  function proceduralMap() {
    const c = document.createElement('canvas');
    c.width = TEX_W; c.height = TEX_H;
    const g = c.getContext('2d');
    const X = (lon) => ((lon + 180) / 360) * TEX_W, Y = (lat) => ((90 - lat) / 180) * TEX_H;
    const sea = g.createLinearGradient(0, 0, 0, TEX_H);
    sea.addColorStop(0, '#1d4f86'); sea.addColorStop(1, '#0b2a52');
    g.fillStyle = sea; g.fillRect(0, 0, TEX_W, TEX_H);
    g.strokeStyle = 'rgba(200,225,255,0.14)';
    g.beginPath();
    for (let lon = -180; lon <= 180; lon += 30) { g.moveTo(X(lon), 0); g.lineTo(X(lon), TEX_H); }
    for (let lat = -60; lat <= 60; lat += 30) { g.moveTo(0, Y(lat)); g.lineTo(TEX_W, Y(lat)); }
    g.stroke();
    const shape = (pts, fill) => {
      g.beginPath();
      pts.forEach(([lon, lat], i) => (i ? g.lineTo(X(lon), Y(lat)) : g.moveTo(X(lon), Y(lat))));
      g.closePath();
      g.fillStyle = fill; g.fill();
      g.strokeStyle = 'rgba(15,35,15,0.55)'; g.stroke();
    };
    LAND.forEach((p) => shape(p, '#3f6b3a'));
    ICE.forEach((p) => shape(p, '#dfe8ef'));
    return c;
  }
  // Carga la foto una sola vez. Si tarda 6 s o falla, usa el mapa procedural; si la foto llega después, la sustituye.
  function loadTexture() {
    let source = 'none';
    const useFallback = () => { if (source === 'none') { source = 'fallback'; setTexture(proceduralMap()); } };
    const timer = setTimeout(useFallback, 6000);
    tex.onload = () => { clearTimeout(timer); source = 'photo'; setTexture(tex); };
    tex.onerror = () => { clearTimeout(timer); useFallback(); };
    tex.src = 'Mundo.jpeg';
  }
  // Ajusta la resolución interna a tamaño CSS × DPR (acotado a 2 y a 240–480 px).
  function resize() {
    const css = globe().clientWidth;
    if (!css) return;                      // oculto: el ResizeObserver reintenta al mostrarse
    const n = Math.max(240, Math.min(480, Math.round(css * Math.min(window.devicePixelRatio || 1, 2))));
    if (n === N) return;
    N = n;
    const c = $('#dingoCanvas');
    c.width = N; c.height = N;
    ctx = c.getContext('2d');
    frameImg = ctx.createImageData(N, N);
    buildMap();
    drawnLon = NaN; drawnSun = NaN;
  }
  // Pinta el disco: textura × luz solar (terminador) + banda cálida en el terminador.
  function draw(now) {
    const s = sun(now);
    const dl = lon0 * DEG - s.lonS;
    const cDl = Math.cos(dl), sDl = Math.sin(dl);
    const d = frameImg.data, off = lon0 + 180;
    for (let m = 0; m < disc.length; m++) {
      const k = disc[m], o = k * 4;
      let u = (lamDeg[k] + off) / 360;
      u -= Math.floor(u);
      const st = (rowArr[k] * TEX_W + Math.min(TEX_W - 1, (u * TEX_W) | 0)) * 4;
      // normal · sol: >0 día, <0 noche (cos(λ − λsol) expandido para no usar cos por píxel)
      const dd = sinPhi[k] * s.sinD + cosPhi[k] * s.cosD * (cosLam[k] * cDl - sinLam[k] * sDl);
      const ramp = Math.min(1, Math.max(0, (dd + 0.15) / 0.3));
      const lit = 0.1 + 0.9 * ramp * ramp * (3 - 2 * ramp);
      const f = shadeArr[k] * lit;
      const warm = Math.max(0, 1 - Math.abs(dd) / 0.08) * 0.28 * shadeArr[k];
      d[o] = texData[st] * f + 90 * warm;
      d[o + 1] = texData[st + 1] * f + 50 * warm;
      d[o + 2] = texData[st + 2] * f + 20 * warm;
      d[o + 3] = 255;
    }
    ctx.putImageData(frameImg, 0, 0);
    drawnLon = lon0; drawnSun = s.key;
  }
  function place() {
    for (const m of markers) {
      const p = project(m.lat, m.lon);
      m.el.style.setProperty('--mx', (p.x * 50).toFixed(2));
      m.el.style.setProperty('--my', (p.y * 50).toFixed(2));
      m.el.dataset.back = p.z < 0 ? '1' : '0';
    }
    if (me) {
      const p = project(me.lat, me.lon);
      meEl.style.setProperty('--mx', (p.x * 50).toFixed(2));
      meEl.style.setProperty('--my', (p.y * 50).toFixed(2));
      meEl.dataset.back = p.z < 0 ? '1' : '0';
    }
    placedLon = lon0;
  }
  function center(lon) {
    if (motion.matches) { lon0 = lon; target = null; return; }
    target = lon0 + ((((lon - lon0) + 540) % 360) - 180);
  }
  function goTo(id) {
    const m = markers.find((x) => x.id === id);
    if (m) center(m.lon);
  }
  function updateCard(now) {
    const m = markers.find((x) => x.id === selected);
    if (!m) return;
    setText($('#dingoName'), cityName(m.id));
    setText($('#dingoZone'), `${m.id.replace(/_/g, ' ')} · ${fmtOffset(zoneOffset(now, m.id))}${m.approx ? ` · ${t('dingoApprox')}` : ''}`);
    setText($('#dingoTime'), `${t('dingoLocal')}: ${clockFor(m.id).format(now)}`);
    let info = t('st' + m.state);
    if (m.state !== 'Cele') {
      const s = Math.floor(m.left / 1000);
      info += ` · ${t('remain', { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60 })}`;
    }
    setText($('#dingoState'), info);
  }
  // Línea de zona horaria (sin permisos) y distancia/botón "fijar" solo si hay un punto con coordenadas reales.
  function updateMeLine() {
    const now = Date.now();
    setText($('#dingoMeLine'), t('meZone', { z: tzName.replace(/_/g, ' '), o: fmtOffset(zoneOffset(now, tzName)) }));
    const sel = markers.find((m) => m.id === selected);
    const ok = Boolean(sel && !sel.approx);
    $('#dingoHome').hidden = !ok;
    $('#dingoDist').hidden = !(ok && me);
    if (ok && me) setText($('#dingoDist'), t('meDist', { d: Math.round(haversineKm(me, sel)).toLocaleString(lang()), c: cityName(sel.id) }));
  }
  function setMe(next) {
    me = next;
    meEl.hidden = !next;
    placedLon = NaN;
    updateMeLine();
  }
  // GPS solo por clic; la posición vive en memoria y no se guarda.
  function locate() {
    if (!navigator.geolocation) { toast(t('geoNo')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lon: p.coords.longitude }); center(p.coords.longitude); },
      () => toast(t('geoFail')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  }
  // Guarda solo el ID de zona de la lista (no coordenadas).
  function saveHome() {
    if (!selected) return;
    Store.data.settings.homeZone = selected;
    Store.save();
    const c = coords(selected);
    setMe({ lat: c.lat, lon: c.lon });
    toast(t('homeSaved'));
  }
  function select(id) {
    selected = id;
    for (const m of markers) m.el.setAttribute('aria-pressed', String(m.id === id));
    goTo(id);
    $('#dingoCard').hidden = false;
    updateCard(Date.now());
    updateMeLine();
  }
  function step(d) {
    const n = order.length;
    if (!n) return;
    const cur = order.findIndex((m) => m.id === selected);
    const base = cur >= 0 ? cur : order.findIndex((m) => m.state === 'Next');
    select(order[(((base < 0 ? -1 : base) + d) % n + n) % n].id);
  }
  function build(zones) {
    rowsKey = zones.join(',');
    globe().querySelectorAll('.dingo-marker').forEach((el) => el.remove());
    $('#dingoList').replaceChildren();
    markers = zones.map((id) => {
      const c = coords(id);
      const el = h('button', { type: 'button', class: 'dingo-marker', 'aria-pressed': 'false', onclick: () => { if (moved < 6) select(id); } },
        h('span', { class: 'dingo-tag', text: cityName(id) }));
      el.addEventListener('focus', () => goTo(id));
      globe().append(el);
      const row = h('li', { class: 'city' }, h('span', { class: 'city-name', text: cityName(id) }), h('span', { class: 'city-time' }), h('span', { class: 'city-off' }), h('span', { class: 'chip' }));
      $('#dingoList').append(row);
      return { id, lat: c.lat, lon: c.lon, approx: c.approx, el, row, ts: 0, left: 0, state: 'Pend' };
    });
    placedLon = NaN;
  }
  function tick({ now }) {
    const zones = worldZones();
    if (rowsKey !== zones.join(',')) build(zones);
    const u = new Date(now);
    const y = u.getUTCMonth() === 0 && u.getUTCDate() === 1 ? u.getUTCFullYear() : u.getUTCFullYear() + 1;
    const key = `${y}|${rowsKey}`;
    if (!mids.has(key)) mids.set(key, markers.map((m) => wallToEpoch({ y, mo: 1, d: 1 }, m.id)));
    const ts = mids.get(key);
    const left = ts.map((x) => x - now);
    const soonest = Math.min(...left.filter((x) => x > 0));
    markers.forEach((m, i) => {
      m.ts = ts[i]; m.left = left[i];
      m.state = left[i] <= 0 ? 'Cele' : left[i] < 3 * 3600e3 || left[i] === soonest ? 'Next' : 'Pend';
      m.el.dataset.state = m.state;
      m.row.dataset.state = m.state;
      m.el.setAttribute('aria-label', `${cityName(m.id)}: ${t('st' + m.state)}`);
      setText(m.row.children[1], clockFor(m.id).format(now));
      setText(m.row.children[2], fmtOffset(zoneOffset(now, m.id)));
      setText(m.row.children[3], t('st' + m.state));
    });
    order = markers.slice().sort((a, b) => a.ts - b.ts);
    if (selected) updateCard(now);
    updateMeLine();
  }
  // Bucle con pausa: se detiene fuera de pantalla o con la pestaña oculta.
  function loop(ts) {
    if (!isLive()) { running = false; return; }
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
    last = ts;
    if (target !== null) {
      const d = target - lon0;
      if (Math.abs(d) < 0.25) { lon0 = target; target = null; } else lon0 += d * (1 - Math.pow(0.86, dt * 60));
    } else if (!dragging) {
      if (Math.abs(spin) > 1) { lon0 += spin * dt; spin *= Math.pow(0.05, dt); }       // inercia
      else {
        spin = 0;
        if (!motion.matches && !selected && !document.activeElement?.closest?.('#dingoGlobe')) lon0 += 5 * dt;
      }
    }
    if (target === null && (lon0 > 180 || lon0 < -180)) lon0 = ((((lon0 + 180) % 360) + 360) % 360) - 180;
    if (lon0 !== placedLon) place();
    const now = Date.now();
    if (texData && frameImg && (!(Math.abs(lon0 - drawnLon) < 0.25) || sun(now).key !== drawnSun)) draw(now);
    requestAnimationFrame(loop);
  }
  function start() {
    if (running || !isLive()) return;
    running = true; last = 0;
    requestAnimationFrame(loop);
  }
  function init() {
    meEl = document.createElement('span');
    meEl.className = 'dingo-me';
    meEl.hidden = true;
    globe().append(meEl);
    resize();
    loadTexture();
    const g = globe();
    new ResizeObserver(resize).observe(g);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => { onScreen = entries[0].isIntersecting; if (onScreen) start(); }).observe(g);
    } else onScreen = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
    g.addEventListener('pointerdown', (e) => { dragging = true; moved = 0; lastX = e.clientX; lastMove = performance.now(); target = null; spin = 0; });
    g.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, now = performance.now();
      lastX = e.clientX;
      moved += Math.abs(dx);
      lon0 -= dx * 0.35;
      spin = Math.max(-400, Math.min(400, (-dx * 0.35) / Math.max(0.008, (now - lastMove) / 1000)));   // grados/s
      lastMove = now;
    });
    const stop = () => { dragging = false; if (performance.now() - lastMove > 80 || motion.matches) spin = 0; };
    g.addEventListener('pointerup', stop);
    g.addEventListener('pointercancel', stop);
    g.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      target = null;
      lon0 += e.key === 'ArrowLeft' ? -10 : 10;
    });
    $('#dingoPrev').addEventListener('click', () => step(-1));
    $('#dingoNext').addEventListener('click', () => step(1));
    $('#dingoClose').addEventListener('click', () => {
      const id = selected;
      selected = null;
      for (const m of markers) m.el.setAttribute('aria-pressed', 'false');
      $('#dingoCard').hidden = true;
      updateMeLine();
      markers.find((m) => m.id === id)?.el.focus();
    });
    $('#dingoView').addEventListener('click', () => {
      const toList = $('#dingoStage').hidden === false;
      $('#dingoStage').hidden = toList;
      $('#dingoList').hidden = !toList;
      $('#dingoView').setAttribute('aria-pressed', String(toList));
    });
    $('#dingoLocate').addEventListener('click', locate);
    $('#dingoHome').addEventListener('click', saveHome);
    const sunInput = $('#sunDbg');
    if (debugSun) {
      sunInput.parentElement.hidden = false;
      sunInput.addEventListener('input', () => { sunMin = Number(sunInput.value); });
    }
    const hz = Store.data.settings.homeZone;
    if (hz) { const c = coords(hz); if (!c.approx) setMe({ lat: c.lat, lon: c.lon }); }
    updateMeLine();
    Countdown.subscribe(tick);
    start();
  }
  return { init };
})();