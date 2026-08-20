(function () {
  'use strict';

  document.documentElement.classList.add('js');

  // Hero fingerprint — generated with the same deterministic engine as the app.
  var canvas = document.getElementById('heroCanvas');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var CSS_SIZE = 180;
  canvas.width = Math.round(CSS_SIZE * dpr);
  canvas.height = Math.round(CSS_SIZE * dpr);
  canvas.style.width = CSS_SIZE + 'px';
  canvas.style.height = CSS_SIZE + 'px';

  var firstSeed = 3540353696144725570n; // a real captured moment's seed
  var currentSeed = firstSeed;

  function randomSeed() {
    var buf = new Uint8Array(8);
    (crypto.getRandomValues || function (b) {
      for (var i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
      return b;
    })(buf);
    var v = 0n;
    for (var i = 0; i < 8; i++) v = (v << 8n) | BigInt(buf[i]);
    return BigInt.asIntN(64, v);
  }

  function drawHero() {
    var image = NowFingerprint.buildImage(currentSeed);
    NowFingerprint.drawFingerprint(canvas, image);
  }

  drawHero();

  canvas.parentElement.addEventListener('click', function () {
    currentSeed = randomSeed();
    drawHero();
  });

  // Scroll reveal
  var reveals = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  var ioActive = false;

  function inView(r) {
    var rect = r.getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0;
  }

  function revealInView() {
    reveals.forEach(function (r) {
      if (inView(r)) r.classList.add('visible');
    });
  }

  function revealAll() {
    reveals.forEach(function (r) { r.classList.add('visible'); });
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      ioActive = true;
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });
    reveals.forEach(function (r) { io.observe(r); });
    // Safety net: reveal anything already on screen shortly after load.
    setTimeout(revealInView, 900);
  } else {
    revealAll();
  }

  // Fallback for browsers where the observer never fires.
  window.addEventListener('scroll', function () {
    if (!ioActive) revealInView();
  }, { passive: true });
  window.addEventListener('load', function () {
    if (!ioActive) revealAll();
  });

  // Screenshot lightbox
  var lightbox = document.getElementById('lightbox');
  var lightboxImg = document.getElementById('lightboxImg');
  var lightboxCaption = document.getElementById('lightboxCaption');

  document.querySelectorAll('.shot').forEach(function (shot) {
    shot.addEventListener('click', function () {
      var img = shot.querySelector('img');
      lightboxImg.src = img.src;
      lightboxImg.alt = img.alt;
      lightboxCaption.textContent = shot.getAttribute('data-title') || shot.querySelector('figcaption').textContent;
      lightbox.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    });
  });

  function closeLightbox() {
    lightbox.classList.add('hidden');
    document.body.style.overflow = '';
  }

  document.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', function (e) {
    if (e.target === lightbox) closeLightbox();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeLightbox();
  });

  // Ko-fi widget — drawn into the fixed bottom-left container.
  if (window.kofiwidget2) {
    kofiwidget2.init('Donate to help me release iOS version', '#4E5BD6', 'S6S31XB030');
    kofiwidget2.draw('kofi-widget');
  }
})();