(function (global) {
  'use strict';

  const MASK64 = 0xffffffffffffffffn;
  const TWO_POW_53 = 0x20000000000000n; // 2^53
  const PI_F32 = 3.1415927410125732; // Math.fround(Math.PI)

  const PALETTES = [
    ['#B9C1FF', '#7FDCD4', '#6478E8'],
    ['#C9A8E8', '#F08CA8', '#E9C46A'],
    ['#7FDCD4', '#B9C1FF', '#F08CA8'],
    ['#F08CA8', '#E9C46A', '#B9C1FF'],
  ];

  const CAPTURE_ORDER = ['time', 'location', 'weather', 'battery', 'charging', 'network', 'orientation'];

  class SplitMix64 {
    constructor(seed) {
      this.state = BigInt.asUintN(64, seed);
    }
    nextLong() {
      this.state = BigInt.asUintN(64, this.state + 0x9e3779b97f4a7c15n);
      let z = this.state;
      // Mirrors the app's Kotlin SplitMix64 exactly, including its signed
      // constant literals (-0x40A7B892E31B1B47, -0x6B7BABB97C6B0315), which
      // are not the canonical splitmix64 constants.
      let m = BigInt.asUintN(64, BigInt.asIntN(64, z ^ (z >> 30n)) * -0x40a7b892e31b1b47n);
      m = BigInt.asUintN(64, BigInt.asIntN(64, m ^ (m >> 27n)) * -0x6b7babb97c6b0315n);
      return m ^ (m >> 31n);
    }
    nextDouble() {
      return Number(this.nextLong() >> 11n) / Number(TWO_POW_53);
    }
    nextFloat() {
      return Math.fround(this.nextDouble());
    }
    nextInt(bound) {
      const i32 = BigInt.asIntN(32, this.nextLong());
      let m = i32 % BigInt(bound);
      if (m < 0n) m += BigInt(bound);
      return Number(m);
    }
  }

  // Matches kotlinx-serialization-json: field order = declaration order,
  // class discriminator "type" first, encodeDefaults = true (nulls written).
  function formatDouble(v) {
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
  }

  function payloadJson(capability, p) {
    switch (capability) {
      case 'time':
        return '{"type":"time","epochMs":' + String(p.epochMs) + ',"zone":' + JSON.stringify(p.zone) + '}';
      case 'location':
        return '{"type":"location","latitude":' + formatDouble(p.latitude) +
          ',"longitude":' + formatDouble(p.longitude) +
          ',"accuracyMeters":' + (p.accuracyMeters == null ? 'null' : formatDouble(p.accuracyMeters)) + '}';
      case 'weather':
        return '{"type":"weather","temperatureC":' + formatDouble(p.temperatureC) +
          ',"condition":' + JSON.stringify(p.condition) +
          ',"placeName":' + (p.placeName == null ? 'null' : JSON.stringify(p.placeName)) + '}';
      case 'battery':
        return '{"type":"battery","levelPercent":' + String(p.levelPercent) + '}';
      case 'charging':
        return '{"type":"charging","charging":' + (p.charging ? 'true' : 'false') +
          ',"source":' + JSON.stringify(p.source) + '}';
      case 'network':
        return '{"type":"network","networkType":' + JSON.stringify(p.networkType) + '}';
      case 'orientation':
        return '{"type":"orientation","degrees":' + formatDouble(p.degrees) + '}';
      case 'media':
        return '{"type":"media","title":' + JSON.stringify(p.title) +
          ',"artist":' + (p.artist == null ? 'null' : JSON.stringify(p.artist)) +
          ',"source":' + (p.source == null ? 'null' : JSON.stringify(p.source)) + '}';
      default:
        throw new Error('Unknown capability: ' + capability);
    }
  }

  function seedCanonical(capturedAtMs, entries) {
    let out = '{"version":1,"capturedAtMs":' + String(capturedAtMs) + ',"entries":[';
    for (let i = 0; i < entries.length; i++) {
      if (i > 0) out += ',';
      const e = entries[i];
      out += '{"capability":' + JSON.stringify(e.capability) + ',"payload":' + payloadJson(e.capability, e.payload) + '}';
    }
    return out + ']}';
  }

  async function computeSeed(capturedAtMs, entries) {
    const canonical = seedCanonical(capturedAtMs, entries);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
    return new DataView(digest).getBigInt64(0);
  }

  // Mirrors DeterministicFingerprintGenerator.buildImage exactly (Float32 rounding via fround).
  function buildImage(seed) {
    const rng = new SplitMix64(seed);
    const paletteIndex = rng.nextInt(4);
    const shapes = [];

    shapes.push({ kind: 'RING', cx: 0.5, cy: 0.5, radius: 0.42, startAngle: 0, sweepAngle: 0, thickness: 0.012, colorIndex: 0, alpha: 0.5 });
    shapes.push({
      kind: 'ARC', cx: 0.5, cy: 0.5, radius: 0.30,
      startAngle: Math.fround(rng.nextFloat() * 360),
      sweepAngle: Math.fround(170 + Math.fround(rng.nextFloat() * 190)),
      thickness: 0.05, colorIndex: 1, alpha: 0.9,
    });
    shapes.push({ kind: 'DOT', cx: 0.5, cy: 0.5, radius: 0.028, startAngle: 0, sweepAngle: 0, thickness: 0, colorIndex: 2, alpha: 1 });

    const satelliteCount = 9 + rng.nextInt(6);
    for (let i = 0; i < satelliteCount; i++) {
      const angle = Math.fround(rng.nextFloat() * 360);
      const distance = Math.fround(0.13 + Math.fround(rng.nextFloat() * 0.35));
      const radians = Math.fround(Math.fround(angle * PI_F32) / 180);
      const cx = Math.fround(0.5 + Math.cos(radians) * distance);
      const cy = Math.fround(0.5 + Math.sin(radians) * distance);
      const roll = rng.nextInt(10);
      const kind = roll <= 3 ? 'ARC' : roll <= 5 ? 'RING' : roll <= 8 ? 'DOT' : 'LINE';
      shapes.push({
        kind: kind,
        cx: cx, cy: cy,
        radius: Math.fround(0.02 + Math.fround(rng.nextFloat() * 0.085)),
        startAngle: Math.fround(rng.nextFloat() * 360),
        sweepAngle: kind === 'ARC' ? Math.fround(40 + Math.fround(rng.nextFloat() * 240)) : 0,
        thickness: Math.fround(0.006 + Math.fround(rng.nextFloat() * 0.022)),
        colorIndex: rng.nextInt(3),
        alpha: Math.fround(0.30 + Math.fround(rng.nextFloat() * 0.7)),
      });
    }

    return { algoVersion: 1, seed: seed, paletteIndex: paletteIndex, shapes: shapes };
  }

  async function generate(capturedAtMs, entries) {
    const seed = await computeSeed(capturedAtMs, entries);
    return buildImage(seed);
  }

  function hexToRgb(hex) {
    const v = parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  // Renders like FingerprintArtwork (Compose Canvas): angles in degrees, 0 = 3 o'clock, clockwise.
  function drawFingerprint(canvas, image) {
    const ctx = canvas.getContext('2d');
    const size = Math.min(canvas.width, canvas.height);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const palette = PALETTES[image.paletteIndex % PALETTES.length];
    for (const shape of image.shapes) {
      const color = palette[shape.colorIndex % palette.length];
      const rgb = hexToRgb(color);
      ctx.strokeStyle = ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + shape.alpha + ')';
      const px = shape.cx * size;
      const py = shape.cy * size;
      const r = shape.radius * size;
      switch (shape.kind) {
        case 'RING':
          ctx.lineWidth = shape.thickness * size;
          ctx.lineCap = 'butt';
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.stroke();
          break;
        case 'ARC':
          ctx.lineWidth = shape.thickness * size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(px, py, r, -shape.startAngle * Math.PI / 180, (-shape.startAngle + shape.sweepAngle) * Math.PI / 180);
          ctx.stroke();
          break;
        case 'DOT':
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'LINE':
          ctx.lineWidth = shape.thickness * size;
          ctx.lineCap = 'round';
          const radians = shape.startAngle * Math.PI / 180;
          const len = shape.radius * size;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(radians) * len, py + Math.sin(radians) * len);
          ctx.stroke();
          break;
      }
    }
  }

  global.NowFingerprint = {
    generate: generate,
    buildImage: buildImage,
    drawFingerprint: drawFingerprint,
    seedCanonical: seedCanonical,
    payloadJson: payloadJson,
    CAPTURE_ORDER: CAPTURE_ORDER,
  };
})(typeof window !== 'undefined' ? window : globalThis);