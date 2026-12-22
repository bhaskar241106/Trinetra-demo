import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import gsap from 'gsap';
import { createCadMaterials } from './cadUtils';
import { buildPipeline3DScene } from './scenes/Pipeline3D';
import { buildTechLogos3DScene } from './scenes/TechLogos3D';

const STAGE_W = 1280;
const STAGE_H = 720;

const RaghuMasterStageGL = forwardRef(function RaghuMasterStageGL(
  {
    visible,
    worldMode, // 'pipeline' | 'tech_logos'
    cameraPose,
    onPickObject,
  },
  ref
) {
  const hostRef = useRef(null);
  const engRef = useRef(null);
  const cbRef = useRef({ visible, worldMode, onPickObject });
  cbRef.current = { visible, worldMode, onPickObject };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(STAGE_W, STAGE_H, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090e13);
    scene.fog = new THREE.FogExp2(0x090e13, 0.0011);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(40, STAGE_W / STAGE_H, 0.4, 900);
    camera.position.set(104, 58, 118);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 8;
    controls.maxDistance = 420;

    // Blender Cycles Golden-Hour ArchViz Lighting Rig (sharp shadows & dramatic depth)
    scene.add(new THREE.HemisphereLight(0xcdd9e6, 0x10161d, 0.36));
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.05);
    sun.position.set(-135, 96, 115);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -165;
    sun.shadow.camera.right = 165;
    sun.shadow.camera.top = 165;
    sun.shadow.camera.bottom = -165;
    sun.shadow.camera.far = 480;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x5a84ab, 0.65);
    rim.position.set(95, 55, -85);
    scene.add(rim);

    const materials = createCadMaterials();
    const pipeObj = buildPipeline3DScene(materials);
    const techObj = buildTechLogos3DScene(materials);

    scene.add(pipeObj.root, techObj.root);

    engRef.current = {
      renderer, scene, camera, controls, materials,
      pipeObj, techObj,
    };

    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    let down = { x: 0, y: 0 };

    const getPtr = (e) => {
      const r = renderer.domElement.getBoundingClientRect();
      ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      ptr.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    };

    const onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    const onMove = (e) => {
      getPtr(e);
      ray.setFromCamera(ptr, camera);
      const wm = cbRef.current.worldMode;
      const target = wm === 'pipeline' ? pipeObj.root : techObj.root;
      const hit = ray.intersectObjects(target.children, true).find((h) => h.object.userData?.pickType);
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    };
    const onUp = (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      getPtr(e);
      ray.setFromCamera(ptr, camera);
      const wm = cbRef.current.worldMode;
      const target = wm === 'pipeline' ? pipeObj.root : techObj.root;
      const hit = ray.intersectObjects(target.children, true).find((h) => h.object.userData?.pickType);
      if (hit) cbRef.current.onPickObject?.(hit.object.userData);
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);

    const clock = new THREE.Clock();
    let raf = 0;

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = clock.getElapsedTime();
      const cs = cbRef.current;
      if (!cs.visible) return;
      if (cs.worldMode === 'pipeline') pipeObj.update(t);
      if (cs.worldMode === 'tech_logos') techObj.update(t);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const eng = engRef.current;
    if (!eng) return;
    eng.pipeObj.root.visible = worldMode === 'pipeline';
    eng.techObj.root.visible = worldMode === 'tech_logos';
  }, [worldMode]);

  useEffect(() => {
    const eng = engRef.current;
    if (!eng || !cameraPose) return;
    gsap.to(eng.camera.position, { x: cameraPose.pos[0], y: cameraPose.pos[1], z: cameraPose.pos[2], duration: 1.05, ease: 'power3.inOut' });
    gsap.to(eng.controls.target, {
      x: cameraPose.target[0], y: cameraPose.target[1], z: cameraPose.target[2],
      duration: 1.05, ease: 'power3.inOut', onUpdate: () => eng.controls.update(),
    });
  }, [cameraPose]);

  useImperativeHandle(ref, () => ({
    resetCamera() {
      const eng = engRef.current;
      if (!eng || !cameraPose) return;
      gsap.to(eng.camera.position, { x: cameraPose.pos[0], y: cameraPose.pos[1], z: cameraPose.pos[2], duration: 0.9, ease: 'power2.inOut' });
      gsap.to(eng.controls.target, { x: cameraPose.target[0], y: cameraPose.target[1], z: cameraPose.target[2], duration: 0.9, ease: 'power2.inOut', onUpdate: () => eng.controls.update() });
    },
    exportGLB() {
      const eng = engRef.current;
      if (!eng) return;
      const target = worldMode === 'pipeline' ? eng.pipeObj.root : eng.techObj.root;
      new GLTFExporter().parse(target, (res) => {
        const url = URL.createObjectURL(new Blob([res], { type: 'model/gltf-binary' }));
        const a = document.createElement('a'); a.href = url; a.download = `TRINETRA_${worldMode}.glb`; a.click(); URL.revokeObjectURL(url);
      }, (e) => console.error(e), { binary: true });
    },
    screenshot() {
      const eng = engRef.current;
      if (!eng) return;
      eng.renderer.render(eng.scene, eng.camera);
      const a = document.createElement('a'); a.href = eng.renderer.domElement.toDataURL('image/png'); a.download = `TRINETRA_${worldMode}.png`; a.click();
    },
  }));

  return <div ref={hostRef} className="gl-layer" style={{ display: visible ? 'block' : 'none', zIndex: 2 }} />;
});

export default RaghuMasterStageGL;
