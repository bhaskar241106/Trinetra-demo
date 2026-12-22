import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createCadMaterials } from './cadUtils';
import { buildRaghuCollegeScene } from './scenes/RaghuCollege3D';

maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');

const STAGE_W = 1280;
const STAGE_H = 720;
const ORIG_LON = 83.4176;
const ORIG_LAT = 17.9932;
const M_PER_LAT = 110680.0;
const M_PER_LON = 111320.0 * Math.cos((ORIG_LAT * Math.PI) / 180.0);

function buildGeofenceGeoJSON(geofence) {
  if (!geofence || !Number.isFinite(geofence.lon) || !Number.isFinite(geofence.lat)) {
    return { type: 'FeatureCollection', features: [] };
  }
  const r = Math.max(15, geofence.radiusM || 58);
  const ring = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const dx = Math.cos(th) * r;
    const dy = Math.sin(th) * r;
    ring.push([geofence.lon + dx / M_PER_LON, geofence.lat + dy / M_PER_LAT]);
  }
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { radiusM: r },
      geometry: { type: 'Polygon', coordinates: [ring] },
    }],
  };
}

const INITIAL_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
    esriSat: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 17,
      attribution: '© Esri World Imagery',
    },
  },
  layers: [
    {
      id: 'paper-bg',
      type: 'background',
      paint: { 'background-color': '#f4f2ec' },
    },
    {
      id: 'osm-basemap',
      type: 'raster',
      source: 'osm',
      paint: {
        'raster-opacity': 0.88,
        'raster-saturation': -0.45,
        'raster-brightness-min': 0.14,
        'raster-contrast': -0.05,
        'raster-fade-duration': 0,
      },
    },
    {
      id: 'sat-basemap',
      type: 'raster',
      source: 'esriSat',
      layout: { visibility: 'none' },
      paint: { 'raster-opacity': 1, 'raster-fade-duration': 0 },
    },
  ],
};

const MapLibreThree3DStage = forwardRef(function MapLibreThree3DStage(
  {
    visible,
    simStage,
    mapTheme = 'osm', // 'osm' | 'satellite'
    satPovActive,
    ghostMode,
    mapView, // { center, zoom, pitch, bearing }
    dem,
    pipeline,
    earthquakeActive,
    fusionActive,
    explodeFloors,
    selectedBuildingId,
    filteredBuildingIds,
    geofence,
    geofencePickMode,
    onPlaceGeofence,
    onPickObject,
    onUpdatePinCoords,
    onSnapshotsReady,
  },
  ref
) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const styleReadyRef = useRef(false);
  const snapshotsDoneRef = useRef(false);
  const lastPinsKeyRef = useRef('');
  const glStateRef = useRef(null);
  const lastProjRef = useRef(new THREE.Matrix4());
  const cbRef = useRef({
    visible, simStage, mapTheme, satPovActive, ghostMode, earthquakeActive, fusionActive,
    explodeFloors, selectedBuildingId, filteredBuildingIds, pipeline, geofence, geofencePickMode,
    onPlaceGeofence, onPickObject, onUpdatePinCoords, onSnapshotsReady,
  });
  cbRef.current = {
    visible, simStage, mapTheme, satPovActive, ghostMode, earthquakeActive, fusionActive,
    explodeFloors, selectedBuildingId, filteredBuildingIds, pipeline, geofence, geofencePickMode,
    onPlaceGeofence, onPickObject, onUpdatePinCoords, onSnapshotsReady,
  };

  // Initialize Direct 3D OpenStreetMap + Three.js CustomLayer WebGL World
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const map = new maplibregl.Map({
      container: host,
      style: INITIAL_STYLE,
      center: [83.4170, 17.9929],
      zoom: 17.35,
      pitch: 58,
      bearing: -24,
      maxPitch: 80,
      minZoom: 15,
      maxZoom: 20.5,
      antialias: true,
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
    });
    mapRef.current = map;

    const originMerc = maplibregl.MercatorCoordinate.fromLngLat([ORIG_LON, ORIG_LAT], 0);
    const unitScale = originMerc.meterInMercatorCoordinateUnits() * 2.5; // CAMP_H_SCALE = 1 / 2.5m
    const modelBaseMatrix = new THREE.Matrix4()
      .makeTranslation(originMerc.x, originMerc.y, originMerc.z)
      .scale(new THREE.Vector3(unitScale, -unitScale, unitScale))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));

    let rafOrbit = 0;
    const t0 = performance.now();

    map.on('load', () => {
      styleReadyRef.current = true;
      // Crisp 3D Ground Vector Polygons directly on OpenStreetMap from /api/pipeline GeoJSON
      map.addSource('raghu-campus-geo', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'raghu-buildings-halo',
        type: 'fill',
        source: 'raghu-campus-geo',
        paint: {
          'fill-color': [
            'case',
            ['>=', ['get', 'damage_score'], 0.6], 'rgba(223, 107, 90, 0.25)',
            ['>=', ['get', 'damage_score'], 0.38], 'rgba(224, 176, 76, 0.2)',
            'rgba(120, 184, 148, 0.12)',
          ],
        },
      });
      map.addLayer({
        id: 'raghu-buildings-outline',
        type: 'line',
        source: 'raghu-campus-geo',
        paint: {
          'line-color': [
            'case',
            ['>=', ['get', 'damage_score'], 0.6], '#df6b5a',
            ['>=', ['get', 'damage_score'], 0.38], '#e0b04c',
            '#78b894',
          ],
          'line-width': 2.0,
        },
      });

      map.addSource('geofence-zone', {
        type: 'geojson',
        data: buildGeofenceGeoJSON(cbRef.current.geofence),
      });
      map.addLayer({
        id: 'geofence-fill',
        type: 'fill',
        source: 'geofence-zone',
        paint: { 'fill-color': 'rgba(223, 107, 90, 0.13)' },
      });
      map.addLayer({
        id: 'geofence-ring',
        type: 'line',
        source: 'geofence-zone',
        paint: {
          'line-color': '#c94333',
          'line-width': 2.6,
          'line-dasharray': [2.5, 1.5],
        },
      });

      const curTheme = cbRef.current.mapTheme;
      map.setLayoutProperty('osm-basemap', 'visibility', curTheme === 'osm' ? 'visible' : 'none');
      map.setLayoutProperty('sat-basemap', 'visibility', curTheme === 'satellite' ? 'visible' : 'none');
      map.setPaintProperty('paper-bg', 'background-color', curTheme === 'osm' ? '#f4f2ec' : '#0a0f14');

      const threeCustomLayer = {
        id: 'raghu-autocad-3d-layer',
        type: 'custom',
        renderingMode: '3d',
        onAdd(mapInst, gl) {
          const camera = new THREE.Camera();
          const scene = new THREE.Scene();

          const renderer = new THREE.WebGLRenderer({
            canvas: mapInst.getCanvas(),
            context: gl,
            antialias: true,
          });
          renderer.autoClear = false;
          renderer.shadowMap.enabled = false; // Keep MapLibre's active WebGL2 framebuffer intact
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.12;

          // Multi-directional Blender ArchViz lighting rig (sharp depth without FBO switching!)
          scene.add(new THREE.HemisphereLight(0xf0f6fc, 0x26313c, 1.15));
          const sun = new THREE.DirectionalLight(0xfff1dc, 2.35);
          sun.position.set(-135, 110, 115);
          scene.add(sun);

          const rim = new THREE.DirectionalLight(0x6c9cc7, 0.95);
          rim.position.set(110, 65, -90);
          scene.add(rim);

          const fill = new THREE.DirectionalLight(0xc87a4b, 0.45);
          fill.position.set(45, 35, 120);
          scene.add(fill);

          const materials = createCadMaterials();
          const campusGroup = new THREE.Group();
          scene.add(campusGroup);

          glStateRef.current = {
            renderer, scene, camera, materials, campusGroup, campusObj: null,
          };
          mapInst.triggerRepaint();
        },

        render(gl, options) {
          const st = glStateRef.current;
          if (!st || !cbRef.current.visible) return;

          // MapLibre v5/v6 passes CustomRenderMethodInput { defaultProjectionData: { mainMatrix }, modelViewProjectionMatrix }
          const rawMatrix = options?.defaultProjectionData?.mainMatrix || options?.modelViewProjectionMatrix || options;
          const m = new THREE.Matrix4().fromArray(rawMatrix);
          const proj = m.clone().multiply(modelBaseMatrix);
          st.camera.projectionMatrix = proj;
          st.camera.projectionMatrixInverse.copy(proj).invert();
          lastProjRef.current.copy(proj);

          const cs = cbRef.current;
          if (st.campusObj && cs.simStage === 'satellite') {
            const elapsed = (performance.now() - t0) * 0.001;
            st.campusObj.updateSatelliteOrbit(elapsed);
          }

          // Update #1..#3 Projected Rank Pins in 1280x720 stage coordinates (only push to React when pixel coordinates change!)
          if (
            st.campusObj &&
            cs.fusionActive &&
            (cs.simStage === 'analysis' || cs.simStage === 'decision') &&
            cs.pipeline?.buildings?.length
          ) {
            const pins = cs.pipeline.buildings.slice(0, 3).map((b, idx) => {
              const wp = st.campusObj.getBuildingPinAnchor(b.building_id);
              if (!wp) return null;
              wp.applyMatrix4(proj);
              return {
                building_id: b.building_id,
                name: b.name,
                rank: idx + 1,
                visible: wp.z > -1 && wp.z < 1 && (cs.simStage === 'analysis' || idx === 0),
                x: Math.round((wp.x + 1) * 0.5 * STAGE_W),
                y: Math.round((1 - wp.y) * 0.5 * STAGE_H),
              };
            }).filter(Boolean);
            const nextKey = pins.map((p) => `${p.building_id}:${p.visible ? 1 : 0}:${p.x}:${p.y}`).join('|');
            if (nextKey !== lastPinsKeyRef.current) {
              lastPinsKeyRef.current = nextKey;
              cs.onUpdatePinCoords?.(pins);
            }
          } else if (lastPinsKeyRef.current !== '') {
            lastPinsKeyRef.current = '';
            cs.onUpdatePinCoords?.([]);
          }

          st.renderer.resetState();
          st.renderer.render(st.scene, st.camera);
        },
      };

      map.addLayer(threeCustomLayer);

      // Continuous satellite orbit repaint loop when on Slide 02
      const tickSat = () => {
        rafOrbit = requestAnimationFrame(tickSat);
        const cs = cbRef.current;
        if (cs.visible && cs.simStage === 'satellite') {
          if (cs.satPovActive && glStateRef.current?.campusObj) {
            const pov = glStateRef.current.campusObj.getSatelliteCameraPose(true);
            const sx = pov.pos[0] * 2.5;
            const sz = -pov.pos[2] * 2.5;
            const lonNow = ORIG_LON + sx / M_PER_LON;
            const latNow = ORIG_LAT + sz / M_PER_LAT;
            map.jumpTo({ center: [lonNow, latNow], zoom: 18.2, pitch: 10, bearing: -12 });
          }
          map.triggerRepaint();
        }
      };
      tickSat();

      // Exact 3D Raycasting on MapLibre's live WebGL projection matrix!
      const ray = new THREE.Raycaster();
      const invP = new THREE.Matrix4();
      const pNear = new THREE.Vector3();
      const pFar = new THREE.Vector3();

      map.on('click', (e) => {
        const st = glStateRef.current;
        if (!st || !cbRef.current.visible) return;
        if (cbRef.current.geofencePickMode && e.lngLat) {
          cbRef.current.onPlaceGeofence?.(Number(e.lngLat.lng.toFixed(6)), Number(e.lngLat.lat.toFixed(6)));
          return;
        }
        const rect = map.getCanvas().getBoundingClientRect();
        const ndcX = ((e.originalEvent.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.originalEvent.clientY - rect.top) / rect.height) * 2 + 1;

        invP.copy(lastProjRef.current).invert();
        pNear.set(ndcX, ndcY, -1).applyMatrix4(invP);
        pFar.set(ndcX, ndcY, 1).applyMatrix4(invP);
        ray.ray.origin.copy(pNear);
        ray.ray.direction.copy(pFar).sub(pNear).normalize();

        const hits = ray.intersectObjects(st.campusGroup.children, true);
        const hit = hits.find((h) => h.object.userData?.pickType);
        if (hit) {
          cbRef.current.onPickObject?.(hit.object.userData);
          return;
        }
        // Fallback: click directly on OpenStreetMap GeoJSON building footprint
        const feats = map.queryRenderedFeatures(e.point, { layers: ['raghu-buildings-halo'] });
        if (feats?.length) {
          const bid = feats[0].properties?.building_id;
          const b = cbRef.current.pipeline?.buildings?.find((x) => x.building_id === bid);
          if (b) {
            cbRef.current.onPickObject?.({ pickType: 'building_floor', buildingId: b.building_id, floorIndex: 0, building: b });
          }
        }
      });

      map.on('mousemove', (e) => {
        const st = glStateRef.current;
        if (!st || !cbRef.current.visible) return;
        if (cbRef.current.geofencePickMode) {
          map.getCanvas().style.cursor = 'crosshair';
          return;
        }
        const feats = map.queryRenderedFeatures(e.point, { layers: ['raghu-buildings-halo'] });
        map.getCanvas().style.cursor = feats?.length ? 'pointer' : 'grab';
      });
    });

    return () => {
      cancelAnimationFrame(rafOrbit);
      if (glStateRef.current) {
        glStateRef.current.renderer?.dispose();
      }
      map.remove();
    };
  }, []);

  // Populate 3D Raghu Buildings once, then update damage/geofence state incrementally in <5ms
  useEffect(() => {
    const map = mapRef.current;
    if (!dem || !pipeline) return;

    const attachScene = () => {
      const curSt = glStateRef.current;
      if (!curSt) {
        setTimeout(attachScene, 120);
        return;
      }

      if (curSt.campusObj) {
        curSt.campusObj.updateFromPipeline?.(pipeline);
      } else {
        const cObj = buildRaghuCollegeScene(dem, pipeline, curSt.materials, { flatMapMode: true });
        curSt.campusGroup.add(cObj.root);
        curSt.campusObj = cObj;
      }

      const cObj = curSt.campusObj;
      cObj.setGeofence?.(cbRef.current.geofence);
      cObj.setInstantCollapse(cbRef.current.earthquakeActive);
      cObj.setInstantPrisms(cbRef.current.fusionActive);
      cObj.syncMeshes({
        explodeVal: cbRef.current.explodeFloors,
        selectedId: cbRef.current.selectedBuildingId,
        filteredIds: cbRef.current.filteredBuildingIds,
        showAllHelpers: true,
        simStage: cbRef.current.simStage,
      });
      cObj.setGhostMode?.(Boolean(cbRef.current.ghostMode));

      if (map?.getSource('raghu-campus-geo') && pipeline.geojson_collection) {
        map.getSource('raghu-campus-geo').setData(pipeline.geojson_collection);
      }
      map?.triggerRepaint();

      // Generate evidence thumbnails ONCE asynchronously on idle, then release offscreen WebGL context cleanly
      if (!snapshotsDoneRef.current) {
        snapshotsDoneRef.current = true;
        setTimeout(() => {
          try {
            const offRen = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
            offRen.setSize(384, 216, false);
            const offScene = new THREE.Scene();
            offScene.background = new THREE.Color(0x0b1116);
            offScene.add(new THREE.HemisphereLight(0xd9e3ec, 0x182028, 0.7));
            const sun2 = new THREE.DirectionalLight(0xfff1dc, 2.4);
            sun2.position.set(-120, 96, 115);
            offScene.add(sun2);
            const offMats = createCadMaterials();
            const offCampus = buildRaghuCollegeScene(dem, pipeline, offMats, { flatMapMode: false });
            offScene.add(offCampus.root);
            const offCam = new THREE.PerspectiveCamera(40, 16 / 9, 0.4, 900);

            const cap = (cPos, cTgt) => {
              offCampus.setInstantCollapse(true);
              offCampus.syncMeshes({ explodeVal: 0, selectedId: null, filteredIds: null, showAllHelpers: false, simStage: 'normal' });
              offCam.position.set(...cPos);
              offCam.lookAt(...cTgt);
              offCam.updateMatrixWorld();
              offRen.render(offScene, offCam);
              return offRen.domElement.toDataURL('image/jpeg', 0.82);
            };
            const satSnap = cap([12, 134, 28], [12, 4, 20]);
            const offSnap = cap([25.5, 8.2, 42.5], [43.8, 6.2, 44.9]);

            offCampus.root.traverse((o) => {
              if (o.geometry) o.geometry.dispose();
            });
            offRen.forceContextLoss?.();
            offRen.dispose();
            cbRef.current.onSnapshotsReady?.({ satSnap, offSnap });
          } catch (err) {
            console.warn('Snapshot capture skipped:', err);
          }
        }, 650);
      }
    };

    attachScene();
  }, [dem, pipeline]);

  // Toggle Architectural White Paper / OSM 3D vs Satellite 3D safely regardless of tile load status
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const applyBasemap = () => {
      if (map.getLayer('osm-basemap') && map.getLayer('sat-basemap')) {
        map.setLayoutProperty('osm-basemap', 'visibility', mapTheme === 'osm' ? 'visible' : 'none');
        map.setLayoutProperty('sat-basemap', 'visibility', mapTheme === 'satellite' ? 'visible' : 'none');
        if (map.getLayer('paper-bg')) {
          map.setPaintProperty('paper-bg', 'background-color', mapTheme === 'osm' ? '#f4f2ec' : '#0a0f14');
        }
        map.triggerRepaint();
      }
    };
    if (styleReadyRef.current || map.getLayer('osm-basemap')) applyBasemap();
    else map.once('load', applyBasemap);
  }, [mapTheme]);

  // Sync Geofence Zone Polygon on MapLibre + 3D Three.js Stage
  useEffect(() => {
    const map = mapRef.current;
    if (map?.getSource('geofence-zone')) {
      map.getSource('geofence-zone').setData(buildGeofenceGeoJSON(geofence));
      map.triggerRepaint();
    }
    const cObj = glStateRef.current?.campusObj;
    if (cObj) {
      cObj.setGeofence?.(geofence);
      map?.triggerRepaint();
    }
  }, [geofence]);

  // Sync Three.js building state with React props
  useEffect(() => {
    const st = glStateRef.current;
    if (!st?.campusObj) return;
    st.campusObj.setInstantCollapse(earthquakeActive);
    st.campusObj.setInstantPrisms(fusionActive);
    st.campusObj.syncMeshes({
      explodeVal: explodeFloors,
      selectedId: selectedBuildingId,
      filteredIds: filteredBuildingIds,
      showAllHelpers: true,
      simStage,
    });
    if (mapRef.current?.getSource('raghu-campus-geo') && pipeline?.geojson_collection) {
      const filtered = {
        type: 'FeatureCollection',
        features: (pipeline.geojson_collection.features || []).filter(
          (f) => !filteredBuildingIds || filteredBuildingIds.has(f.properties?.building_id)
        ),
      };
      mapRef.current.getSource('raghu-campus-geo').setData(filtered);
    }
    mapRef.current?.triggerRepaint();
  }, [simStage, earthquakeActive, fusionActive, explodeFloors, selectedBuildingId, filteredBuildingIds, pipeline]);

  useEffect(() => {
    const cObj = glStateRef.current?.campusObj;
    if (!cObj) return;
    cObj.setGhostMode?.(Boolean(ghostMode));
    mapRef.current?.triggerRepaint();
  }, [ghostMode]);

  // Smooth Cinematic MapLibre 3D Camera Flight between slides
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapView || !visible) return;
    map.flyTo({
      center: mapView.center,
      zoom: mapView.zoom,
      pitch: mapView.pitch,
      bearing: mapView.bearing,
      duration: 1100,
      essential: true,
    });
  }, [mapView, visible]);

  const forceRepaintSync = () => {
    const cs = cbRef.current;
    glStateRef.current?.campusObj?.syncMeshes({
      explodeVal: cs.explodeFloors,
      selectedId: cs.selectedBuildingId,
      filteredIds: cs.filteredBuildingIds,
      showAllHelpers: true,
      simStage: cs.simStage,
    });
    mapRef.current?.triggerRepaint();
  };

  useImperativeHandle(ref, () => ({
    runEarthquakeSim() {
      glStateRef.current?.campusObj?.triggerEarthquakeSimulation(forceRepaintSync);
    },
    resetEarthquakeSim() {
      glStateRef.current?.campusObj?.resetEarthquakeSimulation(forceRepaintSync);
    },
    runSatScanSim(onDone) {
      const cObj = glStateRef.current?.campusObj;
      if (!cObj) { onDone?.(); return; }
      let doneCalled = false;
      const finishOnce = () => {
        if (doneCalled) return;
        doneCalled = true;
        forceRepaintSync();
        onDone?.();
      };
      const guard = setTimeout(finishOnce, 2100);
      cObj.triggerSatelliteSweep(forceRepaintSync, () => {
        clearTimeout(guard);
        finishOnce();
      });
    },
    runPoliceCaptureSim(onDone) {
      const cObj = glStateRef.current?.campusObj;
      if (!cObj) { onDone?.(); return; }
      let doneCalled = false;
      const finishOnce = () => {
        if (doneCalled) return;
        doneCalled = true;
        forceRepaintSync();
        onDone?.();
      };
      const guard = setTimeout(finishOnce, 2850);
      cObj.triggerOfficerAim(() => mapRef.current?.triggerRepaint(), () => {
        clearTimeout(guard);
        finishOnce();
      });
    },
    runFusionSim() {
      glStateRef.current?.campusObj?.triggerFusionPrisms(forceRepaintSync);
    },
    focusBuilding(b) {
      if (!b || !mapRef.current) return;
      mapRef.current.flyTo({
        center: [b.lon, b.lat],
        zoom: 18.7,
        pitch: 64,
        bearing: -28,
        duration: 900,
      });
    },
    resetCamera() {
      if (!mapRef.current || !mapView) return;
      mapRef.current.flyTo({
        center: mapView.center,
        zoom: mapView.zoom,
        pitch: mapView.pitch,
        bearing: mapView.bearing,
        duration: 850,
      });
    },
    exportGLB() {
      const root = glStateRef.current?.campusGroup;
      if (!root) return;
      new GLTFExporter().parse(root, (res) => {
        const url = URL.createObjectURL(new Blob([res], { type: 'model/gltf-binary' }));
        const a = document.createElement('a'); a.href = url; a.download = 'TRINETRA_Direct3D_OSM_Campus.glb'; a.click(); URL.revokeObjectURL(url);
      }, (e) => console.error(e), { binary: true });
    },
    screenshot() {
      const map = mapRef.current;
      if (!map) return;
      map.triggerRepaint();
      const a = document.createElement('a');
      a.href = map.getCanvas().toDataURL('image/png');
      a.download = 'TRINETRA_Direct3D_OSM.png';
      a.click();
    },
  }));

  return (
    <div
      ref={hostRef}
      className="gl-layer"
      style={{
        display: visible ? 'block' : 'none',
        zIndex: 1,
      }}
    />
  );
});

export default MapLibreThree3DStage;
