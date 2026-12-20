import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import { reducedMotion } from '../lib/motion.jsx';

// Globe en points avec les routes de l'agence : de Béjaïa vers les destinations des clients.
const HOME = { lat: 36.75, lon: 5.06 };
const DESTS = [
  { lat: 48.86, lon: 2.35 }, // Paris
  { lat: 50.85, lon: 4.35 }, // Bruxelles
  { lat: 52.52, lon: 13.4 }, // Berlin
  { lat: 41.9, lon: 12.5 }, // Rome
  { lat: 45.5, lon: -73.57 }, // Montréal
  { lat: 46.81, lon: -71.21 }, // Québec
];

function toVec(lat, lon, r = 1) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

function arcPoints(a, b, n = 90) {
  const va = toVec(a.lat, a.lon);
  const vb = toVec(b.lat, b.lon);
  const angle = va.angleTo(vb);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const v = new THREE.Vector3().copy(va).lerp(vb, t).normalize();
    v.multiplyScalar(1 + Math.sin(Math.PI * t) * (0.06 + angle * 0.22));
    pts.push(v);
  }
  return pts;
}

export default function Globe() {
  const host = useRef(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      return; // Pas de WebGL : le fond dégradé suffit.
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 6.2);

    const globe = new THREE.Group();
    globe.position.y = -0.32;
    scene.add(globe);

    // Points répartis régulièrement (spirale de Fibonacci).
    const N = 5200;
    const pos = new Float32Array(N * 3);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      pos[i * 3] = Math.cos(th) * r;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(th) * r;
    }
    const dotsGeo = new THREE.BufferGeometry();
    dotsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dotsMat = new THREE.PointsMaterial({ color: 0xa8d8f2, size: 0.022, transparent: true, opacity: 0.75, depthWrite: false });
    globe.add(new THREE.Points(dotsGeo, dotsMat));

    // Sphère pleine légèrement teintée pour cacher les points de la face arrière.
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.985, 48, 48),
      new THREE.MeshBasicMaterial({ color: 0x0b3a59 })
    );
    globe.add(core);

    // Halo.
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.09, 48, 48),
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {},
        vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vN; void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(0.45,0.75,0.95,1.0) * i * 0.7; }',
      })
    );
    halo.position.y = -0.32;
    scene.add(halo);

    // Routes dorées + impulsions qui voyagent.
    const gold = new THREE.Color('#E0B64A');
    const routes = DESTS.map((d, i) => {
      const pts = arcPoints(HOME, d);
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: gold, transparent: true, opacity: 0.9 }));
      globe.add(line);
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pulse.visible = false;
      globe.add(pulse);
      const city = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 12), new THREE.MeshBasicMaterial({ color: gold }));
      city.position.copy(toVec(d.lat, d.lon, 1.003));
      globe.add(city);
      return { pts, geo, pulse, offset: i * 0.17, draw: { n: 0 } };
    });
    const home = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    home.position.copy(toVec(HOME.lat, HOME.lon, 1.004));
    globe.add(home);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.045, 32), new THREE.MeshBasicMaterial({ color: gold, transparent: true, side: THREE.DoubleSide }));
    ring.position.copy(toVec(HOME.lat, HOME.lon, 1.006));
    ring.lookAt(new THREE.Vector3(0, 0, 0));
    globe.add(ring);

    // Orientation : l'Atlantique nord et la Méditerranée face à l'écran.
    const baseY = -THREE.MathUtils.degToRad(-25 + 90);
    globe.rotation.set(THREE.MathUtils.degToRad(28), baseY, 0);

    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const still = reducedMotion();
    const tweens = [];
    if (still) {
      routes.forEach((r) => r.geo.setDrawRange(0, r.pts.length));
    } else {
      tweens.push(gsap.from(globe.scale, { x: 0.86, y: 0.86, z: 0.86, duration: 1.6, ease: 'expo.out' }));
      tweens.push(gsap.from(dotsMat, { opacity: 0, duration: 1.4, ease: 'power2.out' }));
      routes.forEach((r, i) => {
        tweens.push(gsap.to(r.draw, {
          n: r.pts.length, duration: 1.4, delay: 0.5 + i * 0.16, ease: 'power2.inOut',
          onUpdate: () => r.geo.setDrawRange(0, Math.floor(r.draw.n)),
          onComplete: () => { r.pulse.visible = true; },
        }));
      });
    }

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      const t = clock.getElapsedTime();
      globe.rotation.y = baseY + Math.sin(t * 0.12) * 0.32;
      ring.scale.setScalar(1 + (t * 0.8) % 1.6);
      ring.material.opacity = 1 - ((t * 0.8) % 1.6) / 1.6;
      routes.forEach((r) => {
        if (!r.pulse.visible) return;
        const k = ((t * 0.28 + r.offset) % 1);
        const idx = Math.floor(k * (r.pts.length - 1));
        r.pulse.position.copy(r.pts[idx]);
      });
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    if (still) renderer.render(scene, camera);
    else raf = requestAnimationFrame(tick);

    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still) raf = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      tweens.forEach((tw) => tw.kill());
      ro.disconnect();
      scene.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className="globe" aria-hidden="true" />;
}
