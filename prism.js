// Prism light for the case hero: a glowing ray-marched pyramid, turned apex-up onto the logo so it spreads
// down the page like the bitmap light it stands in for (styles.css, .case-prism). An experiment for now:
// it is on only with ?prism (its own rainbow) or ?prism=theme (the case's light colours, --a-l … --c-r).
//
// Ported to plain WebGL2 from the Prism background of React Bits (https://reactbits.dev/backgrounds/prism).
// Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0: use, copy, modify, merge,
// publish and distribute as part of an application, website or product, keeping this notice; the component
// itself may not be sold, sublicensed or redistributed, alone, in a bundle or as a ported version.
{
  const mode = new URLSearchParams(location.search).get('prism');
  const beam = document.querySelector('.case-beam');
  const hero = document.querySelector('.case-hero');
  const canvas = mode !== null && beam ? document.createElement('canvas') : null;
  const gl = canvas?.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });

  if (gl) {
    // The settings picked on reactbits.dev
    const S = {
      height: 2.9,
      baseWidth: 4.4,
      glow: 0.85,
      scale: 3.6,
      colorFrequency: 1.5,
      saturation: 1.25,
      timeScale: 0.1,
      hoverStrength: 0.5,
      inertia: 0.08,
      // CSS pixels per canvas pixel. The glow is soft, so one canvas pixel per CSS pixel is plenty even on a
      // retina screen, and half that on a phone, where 100 steps per pixel are expensive
      resolution: matchMedia('(hover: none)').matches ? 0.5 : 1,
    };
    // Size and place in CSS px. On reactbits.dev the prism is sized by its box's height; here the box is the
    // whole light, far taller than the screen, so the prism is sized to reach from the logo down to the first
    // card's top edge instead (measured in resize)
    let PPU = 150;
    // How much of the far glow is cut away (shader, uFloor)
    let FLOOR = 0.3;
    // The logo's centre is 70px below the light's top edge (styles.css, .case-beam)
    const APEX = 70;

    const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

    const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform mat3 uRay;
uniform float uGlow;
uniform vec2 uOffset;
uniform float uColorFreq;
uniform float uCenterShift;
uniform float uInvBaseHalf;
uniform float uInvHeight;
uniform float uMinAxis;
uniform float uPxScale;
uniform sampler2D uPalette;
uniform int uUsePalette;
uniform float uSaturation;
uniform float uFloor;
out vec4 outColor;

const vec4 PHASE_COS = vec4(1.0, 0.5403023058681398, -0.4161468365471424, -0.9899924966004454);
const vec4 PHASE_SIN = vec4(0.0, 0.8414709848078965, 0.9092974268256817, 0.1411200080598672);

float pyramid(vec3 p) {
  vec3 q = vec3(abs(p.x) * uInvBaseHalf, abs(p.y) * uInvHeight, abs(p.z) * uInvBaseHalf);
  return max((q.x + q.y + q.z - 1.0) * uMinAxis * 0.5773502691896258, -p.y);
}

void main() {
  vec2 f = (gl_FragCoord.xy - 0.5 * uResolution - uOffset) * uPxScale;
  vec3 origin = uRay * vec3(f, 0.0);
  vec3 axis = uRay[2];
  float z = 5.0;
  vec4 o = vec4(0.0);
  for (int i = 0; i < 100; i++) {
    vec3 p = origin + axis * z;
    float d = 0.1 + 0.2 * abs(pyramid(p + vec3(0.0, uCenterShift, 0.0)));
    z -= d;
    float phase = (p.y + z) * uColorFreq;
    vec4 band = sin(phase) * PHASE_COS + cos(phase) * PHASE_SIN + 1.0;
    if (uUsePalette == 1) band.rgb = texture(uPalette, vec2(phase * 0.15915494309189535, 0.5)).rgb * 2.0;
    o += band / d;
  }
  vec4 raw = o * o * uGlow / 1e5;
  vec4 e = exp(2.0 * raw);
  vec4 mapped = (e - 1.0) / (e + 1.0);
  // The far glow fills the whole box with a faint veil; below uFloor it is cut away, so the page stays black
  mapped = clamp((mapped - uFloor) / (1.0 - uFloor), 0.0, 1.0);
  vec3 col = clamp(mapped.rgb, 0.0, 1.0);
  float L = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = clamp(mix(vec3(L), col, uSaturation), 0.0, 1.0);
  outColor = vec4(col * mapped.a, mapped.a);
}`;

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (vertex && fragment) {
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
    }

    if (vertex && fragment && gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(program, i);
        u[name] = gl.getUniformLocation(program, name);
      }
      const vao = gl.createVertexArray();

      canvas.className = 'case-prism';
      canvas.setAttribute('aria-hidden', 'true');
      beam.append(canvas);
      hero.classList.add('has-prism');

      // ?prism=theme: the bands run through the case's four light colours instead of the rainbow
      const SIZE = 64;
      let usePalette = 0;
      if (mode === 'theme') {
        const css = getComputedStyle(hero);
        const stops = ['--a-l', '--a-r', '--c-r', '--c-l'].map((name) => css.getPropertyValue(name).trim().split(/\s+/).map(Number));
        if (stops.every((s) => s.length === 3 && s.every(Number.isFinite))) {
          const data = new Uint8Array(SIZE * 4);
          for (let i = 0; i < SIZE; i++) {
            const at = (i / SIZE) * stops.length;
            const a = stops[Math.floor(at) % stops.length];
            const b = stops[(Math.floor(at) + 1) % stops.length];
            const t = at - Math.floor(at);
            const k = t * t * (3 - 2 * t);
            for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(a[c] + (b[c] - a[c]) * k);
            data[i * 4 + 3] = 255;
          }
          const texture = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
          usePalette = 1;
        }
      }

      const rotation = (yaw, pitch) => {
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
        return [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
      };
      const multiply = (a, b) => {
        const out = new Array(9);
        for (let c = 0; c < 3; c++) {
          for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
        }
        return out;
      };

      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pose = { yaw: 0, pitch: 0 };
      const pointer = { x: 0, y: 0, inside: false };
      let time = 0;
      let raf = 0;
      let last = 0;
      let visible = true;

      const draw = () => {
        const half = S.baseWidth / 2;
        // The prism turns slowly about its own axis, tipped a little towards the mouse
        const t = time * S.timeScale;
        const spin = [Math.cos(t), 0, Math.cos(t + 11), 0, 1, 0, Math.cos(t + 33), 0, Math.cos(t)];
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.uniform2f(u.uResolution, canvas.width, canvas.height);
        gl.uniformMatrix3fv(u.uRay, false, multiply(rotation(pose.yaw, pose.pitch), spin));
        gl.uniform1f(u.uGlow, S.glow);
        // Its apex stands on the logo's centre, APEX px below the canvas's top edge (y runs up in WebGL).
        // The apex is 3/4 of the height above the prism's middle (uCenterShift moves it down by 1/4)
        const ppu = PPU * S.resolution;
        gl.uniform2f(u.uOffset, 0, canvas.height / 2 - APEX * S.resolution - S.height * 0.75 * ppu);
        gl.uniform1f(u.uColorFreq, S.colorFrequency);
        gl.uniform1f(u.uCenterShift, S.height * 0.25);
        gl.uniform1f(u.uInvBaseHalf, 1 / half);
        gl.uniform1f(u.uInvHeight, 1 / S.height);
        gl.uniform1f(u.uMinAxis, Math.min(half, S.height));
        gl.uniform1f(u.uPxScale, 1 / ppu);
        gl.uniform1i(u.uUsePalette, usePalette);
        gl.uniform1i(u.uPalette, 0);
        gl.uniform1f(u.uSaturation, S.saturation);
        gl.uniform1f(u.uFloor, FLOOR);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      const card = document.querySelector('.case-card-wide');
      const logo = document.querySelector('.case-logo');
      const resize = () => {
        if (card && logo) {
          // Measured against the hero, which is never transformed (the light is scaled while it opens); the
          // demo frame may scale the whole page, which the ratio of the hero's sizes undoes
          const box = hero.getBoundingClientRect();
          const scale = hero.offsetWidth / Math.max(1, box.width);
          const reach = (card.getBoundingClientRect().top - box.top) * scale - (logo.offsetTop + logo.offsetHeight / 2);
          if (reach > 100) PPU = reach / S.height;
        }
        canvas.width = Math.max(1, Math.round(canvas.clientWidth * S.resolution));
        canvas.height = Math.max(1, Math.round(canvas.clientHeight * S.resolution));
        draw();
        wake();
      };

      const frame = (now) => {
        raf = 0;
        if (!visible || document.hidden) return;
        const dt = last ? Math.min(Math.max((now - last) / 1000, 0.001), 0.05) : 1 / 60;
        last = now;
        time += dt;
        const reach = 0.09 * S.hoverStrength;
        const aim = pointer.inside;
        const follow = 1 - Math.pow(1 - S.inertia, dt * 60);
        pose.yaw += ((aim ? -pointer.x * reach : 0) - pose.yaw) * follow;
        pose.pitch += ((aim ? pointer.y * reach : 0) - pose.pitch) * follow;
        draw();
        raf = requestAnimationFrame(frame);
      };

      function wake() {
        if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
      }

      addEventListener('pointermove', (event) => {
        if (event.pointerType !== 'mouse') return;
        const r = hero.getBoundingClientRect();
        const x = ((event.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        const y = ((event.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
        pointer.inside = Math.abs(x) <= 1 && Math.abs(y) <= 1;
        pointer.x = Math.min(1, Math.max(-1, x));
        pointer.y = Math.min(1, Math.max(-1, y));
      }, { passive: true });
      document.documentElement.addEventListener('pointerleave', () => { pointer.inside = false; });
      document.addEventListener('visibilitychange', () => { last = 0; wake(); });

      // Off screen it stops drawing altogether
      new IntersectionObserver((entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible) { last = 0; wake(); }
      }).observe(canvas);
      new ResizeObserver(resize).observe(canvas);
      // For tuning from the console while it is an experiment
      window.prism = {
        set(o) { if (o.floor != null) FLOOR = o.floor; if (o.glow != null) S.glow = o.glow; if (o.ppu != null) PPU = o.ppu; draw(); },
        // Alpha (0…255) at points of the canvas, given as fractions of its width and height from the top left
        sample(points) {
          draw();
          const px = new Uint8Array(4);
          return points.map(([fx, fy]) => {
            gl.readPixels(Math.round(fx * canvas.width), Math.round((1 - fy) * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return [...px];
          });
        },
        info: () => ({ PPU, FLOOR, w: canvas.width, h: canvas.height }),
      };
    }
  }
}
