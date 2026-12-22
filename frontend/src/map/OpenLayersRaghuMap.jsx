import React, { useEffect, useRef } from 'react';
import Map from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import XYZ from 'ol/source/XYZ';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import { fromLonLat } from 'ol/proj';
import { Fill, Stroke, Style } from 'ol/style';
import 'ol/ol.css';

export default function OpenLayersRaghuMap({
  pipeline,
  selectedBuildingId,
  onSelectBuilding,
  minConfidence = 0,
}) {
  const targetRef = useRef(null);
  const mapRef = useRef(null);
  const vectorSrcRef = useRef(null);
  const selectedRef = useRef(selectedBuildingId);
  selectedRef.current = selectedBuildingId;
  const onSelectRef = useRef(onSelectBuilding);
  onSelectRef.current = onSelectBuilding;

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;

    const vecSrc = new VectorSource();
    vectorSrcRef.current = vecSrc;

    const vecLayer = new VectorLayer({
      source: vecSrc,
      style: (feature) => {
        const bid = feature.get('building_id');
        const cls = feature.get('damage_classification') || '';
        const isSel = bid === selectedRef.current;
        const fillCol = cls.includes('Severe')
          ? 'rgba(223, 107, 90, 0.22)'
          : cls.includes('Moderate')
          ? 'rgba(224, 176, 76, 0.18)'
          : 'rgba(120, 184, 148, 0.12)';
        const strokeCol = isSel
          ? '#ffffff'
          : cls.includes('Severe')
          ? '#ff5a4f'
          : cls.includes('Moderate')
          ? '#f2be49'
          : '#78b894';
        return new Style({
          fill: new Fill({ color: fillCol }),
          stroke: new Stroke({ color: strokeCol, width: isSel ? 2.6 : 1.4 }),
        });
      },
    });

    const satLayer = new TileLayer({
      source: new XYZ({
        url: 'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        crossOrigin: 'anonymous',
      }),
    });

    const map = new Map({
      target: el,
      layers: [satLayer, vecLayer],
      view: new View({
        center: fromLonLat([83.4172, 17.9932]),
        zoom: 16.4,
      }),
      controls: [],
    });

    map.on('singleclick', (evt) => {
      map.forEachFeatureAtPixel(evt.pixel, (feat) => {
        const bid = feat.get('building_id');
        if (bid) {
          onSelectRef.current?.(bid);
          return true;
        }
        return false;
      });
    });

    mapRef.current = map;
    return () => {
      map.setTarget(undefined);
    };
  }, []);

  useEffect(() => {
    const src = vectorSrcRef.current;
    if (!src || !pipeline?.geojson_collection) return;
    const filtered = {
      type: 'FeatureCollection',
      features: (pipeline.geojson_collection.features || []).filter(
        (f) => (f.properties?.confidence_score ?? 1) >= minConfidence
      ),
    };
    const features = new GeoJSON().readFeatures(filtered, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    });
    src.clear();
    src.addFeatures(features);
  }, [pipeline, minConfidence]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pipeline?.buildings || !selectedBuildingId) return;
    vectorSrcRef.current?.changed();
    const b = pipeline.buildings.find((x) => x.building_id === selectedBuildingId);
    if (b) {
      map.getView().animate({ center: fromLonLat([b.lon, b.lat]), duration: 450 });
    }
  }, [selectedBuildingId, pipeline]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={targetRef} style={{ width: '100%', height: '100%' }} />
      <div className="mono" style={{ position: 'absolute', bottom: 5, left: 6, fontSize: 9, padding: '2px 6px', background: 'rgba(10,15,20,0.88)', color: 'var(--ivory-2)', borderRadius: 3, pointerEvents: 'none' }}>
        OPENLAYERS // ORIGINAL GOOGLE SATELLITE MAP (RAGHU CAMPUS)
      </div>
    </div>
  );
}
