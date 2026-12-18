// Cylindrical page curl. Each visible strip follows a chord of the same
// moving cylinder: the old printing stays attached to its material coordinates,
// rather than sliding independently or swapping pictures halfway through.

const activeTurns = new WeakMap();
const duration = 640;
const ribbonCount = 24;

function element(tag, styles) {
  const node = document.createElement(tag);
  Object.assign(node.style, styles);
  return node;
}

// Preserve the sheet's ID-based CSS without inserting duplicate document IDs.
function snapshotRules(rules) {
  let text = '';
  for (const rule of rules) {
    if (rule.selectorText && /#[\w-]+/.test(rule.selectorText)) {
      const selector = rule.selectorText.replace(/#([\w-]+)/g, '[data-curl-id="$1"]');
      text += `${selector}{${rule.style.cssText}}\n`;
    } else if (rule.cssRules && rule.conditionText) {
      const nested = snapshotRules(rule.cssRules);
      if (nested) text += `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${nested}}\n`;
    }
  }
  return text;
}

function capture(sheet, width, height) {
  const copy = sheet.cloneNode(true);
  const originals = [sheet, ...sheet.querySelectorAll('*')];
  const copies = [copy, ...copy.querySelectorAll('*')];
  for (let i = 0; i < copies.length; i++) {
    const node = copies[i];
    const original = originals[i];
    if (node.id) {
      node.setAttribute('data-curl-id', node.id);
      node.removeAttribute('id');
    }
    // Freeze live form values (rather than default attributes) and sever links
    // to the real controls. The copy is inert as a whole as well.
    if (original instanceof HTMLInputElement) {
      node.checked = original.checked;
      node.value = original.value;
      node.removeAttribute('name');
    }
    for (const attr of ['for', 'form', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-live', 'aria-atomic', 'autofocus']) {
      node.removeAttribute(attr);
    }
    node.classList.remove('row-enter', 'just-completed', 'shake');
  }
  copy.removeAttribute('data-turn');
  copy.removeAttribute('data-turn-phase');
  copy.classList.add('curl-stock');
  Object.assign(copy.style, {
    position: 'absolute', top: '0', left: '0', width: `${width}px`,
    height: `${height}px`, minHeight: '0', margin: '0', transform: 'none',
    boxShadow: 'inset 0 0 90px rgba(126,101,62,.16)', pointerEvents: 'none',
  });
  return copy;
}

/** Capture the outgoing sheet before swapping dates; play after the swap. */
export function preparePageTurn(sheet, direction) {
  activeTurns.get(sheet)?.dispose();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !sheet.isConnected) {
    return { play: () => Promise.resolve(), dispose() {} };
  }

  const width = sheet.offsetWidth;
  let height = sheet.offsetHeight;
  if (!width || !height) return { play: () => Promise.resolve(), dispose() {} };
  const reversed = direction === 'previous';
  const radius = Math.min(106, Math.max(27, width * .115));
  const arc = Math.PI * radius;
  const stock = capture(sheet, width, height);
  const texture = getComputedStyle(sheet, '::before').backgroundImage;
  const layer = element('div', {
    position: 'absolute', inset: '0 auto auto 0', width: `${width}px`, height: `${height}px`,
    zIndex: '20', pointerEvents: 'none', overflow: 'hidden', isolation: 'isolate',
  });
  layer.className = 'page-curl';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');

  const style = document.createElement('style');
  // Insert before the original sheets so equivalent specificity/order is kept
  // for class declarations that override original ID styles on the clone.
  let selectorRules = '';
  for (const styles of document.styleSheets) {
    try { selectorRules += snapshotRules(styles.cssRules); } catch { /* external sheet */ }
  }
  style.textContent = selectorRules + '\n.curl-stock *, .curl-stock *::before, .curl-stock *::after { animation: none !important; transition: none !important; pointer-events: none !important; }';
  layer.append(style);

  const shadow = element('div', {
    position: 'absolute', top: '0', width: `${radius * 1.8}px`, height: `${height}px`,
    background: `linear-gradient(${reversed ? '270deg' : '90deg'}, rgba(46,35,23,.4), rgba(46,35,23,.09) 55%, transparent)`,
  });
  layer.append(shadow);

  function makeRibbon(back) {
    const wrap = element('div', {
      position: 'absolute', top: '0', left: '0', height: '100%',
      overflow: 'hidden', transformOrigin: '0 0', willChange: 'transform',
    });
    const face = back ? element('div', {
      position: 'absolute', inset: '0 auto auto 0', width: `${width}px`, height: '100%',
      backgroundColor: 'var(--paper, #efe7d6)', backgroundImage: texture,
      backgroundSize: 'cover', backgroundPosition: 'center', backgroundBlendMode: 'multiply', opacity: '.97',
    }) : stock.cloneNode(true);
    const shade = element('div', { position: 'absolute', inset: '0', pointerEvents: 'none' });
    wrap.append(face, shade);
    layer.append(wrap);
    return { wrap, face, shade, back };
  }

  const flat = makeRibbon(false);
  const curve = Array.from({ length: ribbonCount }, (_, i) => makeRibbon(i >= ribbonCount / 2));
  const tail = makeRibbon(true);
  // The curled half is above both the flat page and its cast shadow. Each
  // ribbon is rendered in depth order, so the back hides the front at the lip.
  curve.forEach((part, i) => { part.wrap.style.zIndex = String(i + 2); });
  tail.wrap.style.zIndex = String(ribbonCount + 2);

  function map(u, crease) {
    if (u <= crease) return [u, 0];
    const distance = u - crease;
    if (distance >= arc) return [crease - (distance - arc), 2 * radius];
    const angle = distance / radius;
    return [crease + radius * Math.sin(angle), radius * (1 - Math.cos(angle))];
  }

  function drawRibbon(part, from, to, crease, shade) {
    const a = Math.max(0, from);
    const b = Math.min(width, to);
    if (b <= a) { part.wrap.style.display = 'none'; return; }
    part.wrap.style.display = 'block';
    const materialLeft = reversed ? width - b : a;
    const start = map(reversed ? b : a, crease);
    const end = map(reversed ? a : b, crease);
    const x0 = reversed ? width - start[0] : start[0];
    const x1 = reversed ? width - end[0] : end[0];
    const size = b - a;
    const sx = (x1 - x0) / size;
    // A slight vertical lift conveys depth, keeps printed rules continuous,
    // and gives the curl its raised, tactile top/bottom edge.
    const y0 = -start[1] * .14;
    const sy = (-end[1] * .14 - y0) / size;
    part.wrap.style.width = `${size + (b < width ? .65 : 0)}px`;
    part.wrap.style.transform = `matrix(${sx},${sy},0,1,${x0},${y0})`;
    part.face.style.left = `${-materialLeft}px`;
    part.shade.style.background = shade;
  }

  function render(t) {
    // Soft pickup and release, with most of the motion spent in the readable
    // middle of the curl. Continue until even the rolled lip clears the edge.
    const progress = t * t * (3 - 2 * t);
    const crease = width - (width + radius + 1) * progress;
    drawRibbon(flat, 0, crease, crease, 'transparent');
    const step = arc / ribbonCount;
    for (let i = 0; i < ribbonCount; i++) {
      const angle = (i + .5) * Math.PI / ribbonCount;
      const darkness = i < ribbonCount / 2 ? .19 * Math.sin(angle) : .14 + .25 * Math.cos(angle / 2);
      const shade = i < ribbonCount / 2
        ? `rgba(50,36,19,${darkness})`
        : `rgba(89,62,37,${darkness * .66})`;
      drawRibbon(curve[i], crease + i * step, crease + (i + 1) * step, crease, shade);
    }
    drawRibbon(tail, crease + arc, width, crease, 'rgba(69,47,24,.12)');
    shadow.style.transform = `translateX(${reversed ? width - crease - radius * 2.8 : crease + radius}px)`;
    shadow.style.opacity = String(Math.min(1, t * 14, (1 - t) * 12));
  }

  let frame = 0;
  let settled = false;
  let playing = false;
  let resolve;
  const finished = new Promise(done => { resolve = done; });
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  function dispose() {
    if (settled) return;
    settled = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', dispose);
    motion.removeEventListener('change', dispose);
    document.removeEventListener('visibilitychange', onVisibility);
    layer.remove();
    if (activeTurns.get(sheet) === controller) activeTurns.delete(sheet);
    resolve();
  }

  function onVisibility() { if (document.hidden) dispose(); }

  // The new day can be taller than the old one (for example, an empty page).
  // Stretch the old paper's blank lower margin so the new footer cannot peek out
  // beneath a sheet that has not curled away yet.
  const allRibbons = [flat, ...curve, tail];
  function extend(newHeight) {
    if (!(newHeight > height)) return;
    height = newHeight;
    layer.style.height = `${height}px`;
    shadow.style.height = `${height}px`;
    for (const part of allRibbons) {
      part.wrap.style.height = `${height}px`;
      part.face.style.height = `${height}px`;
    }
  }

  function play() {
    if (settled || playing) return finished;
    if (motion.matches || document.hidden || !sheet.isConnected || sheet.offsetWidth !== width) {
      dispose();
      return finished;
    }
    extend(sheet.offsetHeight);
    playing = true;
    const start = performance.now();
    function tick(now) {
      if (settled) return;
      const t = Math.min(1, (now - start) / duration);
      render(t);
      if (t >= 1 || !sheet.isConnected) dispose();
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return finished;
  }

  const controller = { play, dispose };
  activeTurns.set(sheet, controller);
  // Cover the outgoing sheet immediately; no intermediate frame can paint the
  // new date before the curl begins.
  render(0);
  sheet.append(layer);
  window.addEventListener('resize', dispose);
  motion.addEventListener('change', dispose);
  document.addEventListener('visibilitychange', onVisibility);
  return controller;
}
