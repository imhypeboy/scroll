(() => {
  const strip = document.querySelector('.photo-strip');
  const map = document.getElementById('photo-strip-map');
  // SVG URL backdrop filters are an enhancement for Chromium. Safari uses the CSS glass surface.
  const chromium = navigator.userAgentData?.brands.some(({ brand }) => brand === 'Chromium')
    ?? /Chrome\//.test(navigator.userAgent);
  if (!strip || !map || !chromium || !window.ResizeObserver ||
      !CSS.supports('backdrop-filter', 'url("#photo-strip-lens")')) return;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;

  let frame;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const { width, height } = strip.getBoundingClientRect();
      if (!width || !height) return;
      const style = getComputedStyle(strip);
      const radius = parseFloat(style.borderTopLeftRadius);
      const edge = parseFloat(style.getPropertyValue('--glass-edge'));
      canvas.width = Math.ceil(width / 2);
      canvas.height = Math.ceil(height / 2);
      const pixels = context.createImageData(canvas.width, canvas.height);

      // Encode the rounded rectangle's inward edge normals as red and green offsets.
      for (let row = 0; row < canvas.height; row++) {
        for (let col = 0; col < canvas.width; col++) {
          const x = (col + .5) * width / canvas.width - width / 2;
          const y = (row + .5) * height / canvas.height - height / 2;
          const dx = Math.abs(x) - (width / 2 - radius);
          const dy = Math.abs(y) - (height / 2 - radius);
          const corner = Math.hypot(Math.max(0, dx), Math.max(0, dy));
          const distance = radius - corner - Math.min(0, Math.max(dx, dy));
          const strength = Math.max(0, 1 - Math.max(0, distance) / edge) ** 2;
          const nx = corner ? Math.max(0, dx) / corner : Number(dx > dy);
          const ny = corner ? Math.max(0, dy) / corner : Number(dy >= dx);
          const offset = (row * canvas.width + col) * 4;
          pixels.data[offset] = 128 - Math.sign(x) * nx * strength * 115;
          pixels.data[offset + 1] = 128 - Math.sign(y) * ny * strength * 115;
          pixels.data[offset + 3] = 255;
        }
      }

      context.putImageData(pixels, 0, 0);
      map.setAttribute('width', width);
      map.setAttribute('height', height);
      map.setAttribute('href', canvas.toDataURL());
      strip.setAttribute('data-refraction', '');
    });
  });
  observer.observe(strip);
})();
