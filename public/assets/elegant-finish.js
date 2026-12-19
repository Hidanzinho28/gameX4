/* Product detail depth uses pointer events only while interacting. */
(() => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const panels = document.querySelectorAll('.product-hero .product-media');

  panels.forEach(panel => {
    let frame = 0;
    let point = null;

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      point = null;
      panel.classList.remove('gx-detail-press');
      panel.style.removeProperty('--gx-detail-x');
      panel.style.removeProperty('--gx-detail-y');
    }

    function render() {
      frame = 0;
      if (!point) return;
      const bounds = panel.getBoundingClientRect();
      const horizontal = (point.x - bounds.left) / bounds.width - .5;
      const vertical = (point.y - bounds.top) / bounds.height - .5;
      panel.style.setProperty('--gx-detail-x', `${-vertical * 5}deg`);
      panel.style.setProperty('--gx-detail-y', `${horizontal * 6}deg`);
    }

    panel.addEventListener('pointermove', event => {
      if (reducedMotion.matches || !finePointer.matches || event.pointerType !== 'mouse') return;
      point = {x: event.clientX, y: event.clientY};
      if (!frame) frame = requestAnimationFrame(render);
    });
    panel.addEventListener('pointerdown', event => {
      if (!reducedMotion.matches && event.pointerType !== 'mouse') panel.classList.add('gx-detail-press');
    });
    window.addEventListener('pointerup', reset);
    panel.addEventListener('pointerleave', reset);
    panel.addEventListener('pointercancel', reset);
    window.addEventListener('blur', reset);
    reducedMotion.addEventListener('change', reset);
    finePointer.addEventListener('change', reset);
  });
})();
/* Use one stroke language while keeping each control's visible label. */
(() => {
  function icon(paths, className) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('gx-control-icon', className);
    paths.forEach(shape => {
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.setAttribute('d', shape);
      svg.append(path);
    });
    return svg;
  }

  const cartPaths = ['M3 4h2l2.2 10.5a2 2 0 0 0 2 1.5h7.6a2 2 0 0 0 2-1.6L20 8H6', 'M10 20h.01M17 20h.01'];
  const arrowPaths = ['M4 12h15', 'm13 6 6 6-6 6'];
  document.querySelectorAll('header .cart-btn svg').forEach(current => {
    current.replaceWith(icon(cartPaths, 'gx-cart-icon'));
  });
  document.querySelectorAll('.card-action svg').forEach(current => {
    current.replaceWith(icon(arrowPaths, 'gx-arrow-icon'));
  });
  document.querySelectorAll('.mystery-card .card-action > span').forEach(current => {
    current.replaceWith(icon(arrowPaths, 'gx-arrow-icon'));
  });
  document.querySelectorAll('.product-hero .buy-row button').forEach(button => {
    const addToCart = button.textContent.includes('Adicionar');
    button.prepend(icon(addToCart ? cartPaths : arrowPaths, addToCart ? 'gx-cart-icon' : 'gx-arrow-icon'));
  });
  document.querySelectorAll('.cat-pill[data-filter]').forEach(button => {
    const heading = document.getElementById('category-' + button.dataset.filter);
    const source = heading?.closest('.category-heading')?.querySelector('.category-index svg');
    if (!source) return;
    const symbol = source.cloneNode(true);
    symbol.classList.add('gx-control-icon', 'gx-category-icon');
    button.prepend(symbol);
  });
})();
