/* A small WebGL scene for the non-chess games. It reuses the chess board's maths, shaders and mesh builders (Board3D.kit),
 * and adds: textured cards (from an atlas), soft shadows, and a camera that orbits a target.
 * A "frame" is { under: [...], flats: [...], over: [...] }, drawn in that order. Items are
 *   { m: 'meshName', x, y, z, ry, rx, rz, s, c: [r,g,b], spec }          a lit mesh
 *   { card: cell, back: cell, x, y, z, ry, rx, rz, s, glow: [r,g,b], dim } a playing card (face on top when rx = 0)
 *   { x, z, y, w, d, c: [r,g,b,a], mode, ry }                              a flat overlay (mode as in chess: 0 square, 1 shadow, 2 dot, 3 ring, 4 glow)
 */
(function () {
  'use strict';
  const K = window.Board3D && window.Board3D.kit;
  if (!K) return;
  const { persp, lookAt, mul, invert, norm, sub, modelMat } = K;

  const VT = 'attribute vec3 aPos;uniform mat4 uVP,uM;uniform float uNy,uBack;varying vec2 vUv;varying vec3 vN,vP;void main(){vec4 p=uM*vec4(aPos,1.);vP=p.xyz;vN=mat3(uM)*vec3(0.,uNy,0.);' +
    'float u=aPos.x+.5;vUv=vec2(uBack>.5?1.-u:u,(aPos.z+.7)/1.4);gl_Position=uVP*p;}';
  const FT = 'precision mediump float;varying vec2 vUv;varying vec3 vN,vP;uniform sampler2D uTex;uniform vec4 uRect;uniform vec3 uEye,uL1,uL2,uGlow;uniform float uDim;' +
    'void main(){vec3 n=normalize(vN);vec3 v=normalize(uEye-vP);vec4 t=texture2D(uTex,uRect.xy+vUv*uRect.zw);float d=max(dot(n,uL1),0.)*.4+max(dot(n,uL2),0.)*.1;' +
    'vec3 h=normalize(uL1+v);float s=pow(max(dot(n,h),0.),36.)*.18;vec3 c=t.rgb*(.62+d)*uDim+uGlow+vec3(s);gl_FragColor=vec4(c,1.);}';

  // rotation about x then y then z, then translate: M = T * Ry * Rx * Rz * S
  function trs(x, y, z, ry, rx, rz, sx, sy, sz) {
    let M = modelMat(0, 0, 0, ry || 0, 1, 1, 1);
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); M = mul(M, new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1])); }
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); M = mul(M, new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); }
    if (sx !== 1 || sy !== 1 || sz !== 1) M = mul(M, new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]));
    M[12] = x; M[13] = y; M[14] = z;
    return M;
  }
  const scl = (s) => (typeof s === 'number' ? [s, s, s] : s || [1, 1, 1]);

  function create(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { antialias: true, alpha: true }) || canvas.getContext('experimental-webgl', { antialias: true, alpha: true }); } catch (e) { gl = null; }
    if (!gl) return null;
    const prog = (vs, fs, attrs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      return { p, u };
    };
    let lit, flat, tex;
    try { lit = prog(K.VS, K.FS, ['aPos', 'aN']); flat = prog(K.VS2, K.FS2, ['aPos', 'aN']); tex = prog(VT, FT, ['aPos']); } catch (e) { return null; }
    const buf = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 6 }; };
    const up = [0, 1, 0];
    const unitArr = []; K.quad(unitArr, [-.5, 0, -.5], [-.5, 0, .5], [.5, 0, .5], [.5, 0, -.5], up, up, up, up);
    const unit = buf(unitArr);
    const cardArr = []; K.quad(cardArr, [-.5, 0, -.7], [-.5, 0, .7], [.5, 0, .7], [.5, 0, -.7], up, up, up, up);
    const cardQ = buf(cardArr);
    const slabArr = []; K.box(slabArr, 0, 0, 0, 1, 1, 1, 0);
    const meshes = { slab: buf(slabArr) };

    const S = {
      gl, canvas, ok: true, meshes, atlas: null, vp: null, eye: null, pending: false, tick: null, noAnim: false,
      mesh(name, arr) { if (!meshes[name]) meshes[name] = buf(arr); return meshes[name]; },
      setAtlas(cv, cols, rows) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        S.atlas = { t, cols, rows };
      },
      matrices(cam) {
        const c = canvas, aspect = (c.clientWidth || 1) / (c.clientHeight || 1);
        const sa = Math.sin(cam.az), ca = Math.cos(cam.az), ce = Math.cos(cam.el);
        const tg = [cam.tx || 0, cam.ty || 0, cam.tz || 0];
        const dist = cam.dist * (aspect < (cam.minAspect || 1.1) ? (cam.minAspect || 1.1) / aspect : 1);
        const eye = [tg[0] + dist * sa * ce, tg[1] + dist * Math.sin(cam.el), tg[2] + dist * ca * ce];
        S.eye = eye; S.vp = mul(persp(cam.fov || 0.56, aspect, 0.5, 120), lookAt(eye, tg, [0, 1, 0]));
        return S.vp;
      },
      ray(cx, cy, cam) {
        const r = canvas.getBoundingClientRect();
        if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
        const inv = invert(S.matrices(cam)); if (!inv) return null;
        const nx = (cx - r.left) / r.width * 2 - 1, ny = 1 - (cy - r.top) / r.height * 2;
        const un = (z) => { const w = inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15]; return [(inv[0] * nx + inv[4] * ny + inv[8] * z + inv[12]) / w, (inv[1] * nx + inv[5] * ny + inv[9] * z + inv[13]) / w, (inv[2] * nx + inv[6] * ny + inv[10] * z + inv[14]) / w]; };
        const o = un(-1), f = un(1);
        return { o, d: norm(sub(f, o)) };
      },
      /** Where a screen point meets the horizontal plane y = h (null if it points away from it). */
      hitY(cx, cy, cam, h) {
        const ry = S.ray(cx, cy, cam); if (!ry || Math.abs(ry.d[1]) < 1e-6) return null;
        const t = (h - ry.o[1]) / ry.d[1]; if (t < 0) return null;
        return { x: ry.o[0] + t * ry.d[0], z: ry.o[2] + t * ry.d[2] };
      },
      /** Where a screen point meets the vertical plane z = h (used by Connect Four). */
      hitZ(cx, cy, cam, h) {
        const ry = S.ray(cx, cy, cam); if (!ry || Math.abs(ry.d[2]) < 1e-6) return null;
        const t = (h - ry.o[2]) / ry.d[2]; if (t < 0) return null;
        return { x: ry.o[0] + t * ry.d[0], y: ry.o[1] + t * ry.d[1] };
      },
      request() { if (!S.pending) { S.pending = true; requestAnimationFrame(() => { S.pending = false; S.run(); }); } },
      run() {
        if (!S.tick || !S.ok) return;
        const out = S.tick(performance.now()); if (!out) return;
        S.draw(out.frame, out.cam);
        if (out.again) S.request();
      },
      draw(frame, cam) {
        const c = canvas, dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
        if (!w || !h) return;
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
        const vp = S.matrices(cam), sa = Math.sin(cam.az), ca = Math.cos(cam.az);
        const rot = (v) => norm([v[0] * ca + v[2] * sa, v[1], -v[0] * sa + v[2] * ca]);
        const L1 = rot(cam.l1 || [0.45, 1, 0.55]), L2 = rot([-0.6, 0.5, -0.5]);
        const bind = (m, normals) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); if (normals) { gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); } else gl.disableVertexAttribArray(1); };
        const drawList = (list) => {
          for (const it of list) {
            if (it.card !== undefined) {
              if (!S.atlas) continue;
              const a = S.atlas, s = scl(it.s);
              const M = trs(it.x, it.y, it.z, it.ry, it.rx, it.rz, s[0], s[1], s[2]);
              // thin edge slab
              let P = lit; gl.useProgram(P.p); gl.disable(gl.BLEND); gl.depthMask(true);
              gl.uniformMatrix4fv(P.u.uVP, false, vp); gl.uniform3fv(P.u.uEye, S.eye); gl.uniform3fv(P.u.uL1, L1); gl.uniform3fv(P.u.uL2, L2);
              bind(meshes.slab, true);
              gl.uniformMatrix4fv(P.u.uM, false, trs(it.x, it.y, it.z, it.ry, it.rx, it.rz, s[0], 0.03 * s[1], 1.4 * s[2]));
              gl.uniform3fv(P.u.uColor, [0.93, 0.93, 0.9]); gl.uniform1f(P.u.uSpec, 0.1); gl.drawArrays(gl.TRIANGLES, 0, meshes.slab.n);
              P = tex; gl.useProgram(P.p);
              gl.uniformMatrix4fv(P.u.uVP, false, vp); gl.uniform3fv(P.u.uEye, S.eye); gl.uniform3fv(P.u.uL1, L1); gl.uniform3fv(P.u.uL2, L2);
              gl.uniform3fv(P.u.uGlow, it.glow || [0, 0, 0]); gl.uniform1f(P.u.uDim, it.dim == null ? 1 : it.dim);
              gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(P.u.uTex, 0);
              bind(cardQ, false);
              for (const side of [0, 1]) {
                const cell = side ? it.back : it.card, cw = 1 / a.cols, ch = 1 / a.rows;
                gl.uniform4fv(P.u.uRect, [(cell % a.cols) * cw, Math.floor(cell / a.cols) * ch, cw, ch]);
                gl.uniform1f(P.u.uNy, side ? -1 : 1); gl.uniform1f(P.u.uBack, side);
                gl.uniformMatrix4fv(P.u.uM, false, mulOff(M, side ? -0.0155 : 0.0155));
                gl.drawArrays(gl.TRIANGLES, 0, cardQ.n);
              }
            } else {
              const P = lit; gl.useProgram(P.p); gl.disable(gl.BLEND); gl.depthMask(true);
              gl.uniformMatrix4fv(P.u.uVP, false, vp); gl.uniform3fv(P.u.uEye, S.eye); gl.uniform3fv(P.u.uL1, L1); gl.uniform3fv(P.u.uL2, L2);
              const m = meshes[it.m]; if (!m) continue; const s = scl(it.s);
              bind(m, true); gl.uniformMatrix4fv(P.u.uM, false, trs(it.x, it.y, it.z, it.ry, it.rx, it.rz, s[0], s[1], s[2]));
              gl.uniform3fv(P.u.uColor, it.c || [1, 1, 1]); gl.uniform1f(P.u.uSpec, it.spec == null ? 0.4 : it.spec); gl.drawArrays(gl.TRIANGLES, 0, m.n);
            }
          }
        };
        // a point offset along the card's own up axis (so the face sits just above the slab)
        function mulOff(M, dy) { const o = new Float32Array(M), l = Math.hypot(M[4], M[5], M[6]) || 1; o[12] += M[4] / l * dy; o[13] += M[5] / l * dy; o[14] += M[6] / l * dy; return o; }
        drawList(frame.under || []);
        if (frame.flats && frame.flats.length) {
          const P = flat; gl.useProgram(P.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
          gl.uniformMatrix4fv(P.u.uVP, false, vp); bind(unit, false);
          for (const f of frame.flats) {
            gl.uniformMatrix4fv(P.u.uM, false, trs(f.x, f.y == null ? 0.004 : f.y, f.z, f.ry, 0, 0, f.w, 1, f.d == null ? f.w : f.d));
            gl.uniform4fv(P.u.uColor, f.c); gl.uniform1f(P.u.uMode, f.mode || 0); gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
          gl.disable(gl.BLEND); gl.depthMask(true);
        }
        drawList(frame.over || []);
      },
    };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); S.ok = false; if (S.onLost) S.onLost(); });
    if (window.ResizeObserver) new ResizeObserver(() => S.request()).observe(canvas);
    return S;
  }
  window.Scene3D = { create, trs };
})();
