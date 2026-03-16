<script setup>
import { onMounted, watch, ref, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePoliceStore } from './stores/policeStore';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const store = usePoliceStore();
const route = useRoute();
const router = useRouter();

const mapRef = ref(null);
let map = null;
let markerLayer = null;
const mapMarkers = {}; 

onMounted(async () => {
  initMap();
  
  await store.loadData();
  store.startBackgroundRefresh();
  
  renderMarkers();

  // Watch for filtered data changes
  watch(() => store.filteredFeatures, () => {
    renderMarkers();
  }, { deep: false });

  // Watch route ID for deep linking
  watch(() => route.params.id, (newId) => {
    if(newId) deepLinkTo(newId);
  }, { immediate: true });
});

function initMap() {
  const mapCenter = [44.9778, -93.2650];
  map = L.map(mapRef.value, { zoomControl: false }).setView(mapCenter, 12);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO'
  }).addTo(map);
  
  markerLayer = L.layerGroup().addTo(map);
}

function buildPropsHtml(props) {
  let html = '';
  const excludeKeys = ['OBJECTID', 'centerLatitude', 'centerLongitude', 'centerX', 'centerY', 'Offense', 'offense', 'ForceType', 'Problem'];
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === '') continue;
    if (excludeKeys.includes(key)) continue;
    let displayKey = key.replace(/([A-Z])/g, ' $1').trim();
    displayKey = displayKey.charAt(0).toUpperCase() + displayKey.slice(1);
    let displayValue = value;
    if ((key.toLowerCase().includes('date') || key.toLowerCase().includes('time')) && typeof value === 'number' && value > 1000000) {
      displayValue = new Date(value).toLocaleString();
    }
    html += `<div class="custom-popup-row"><span class="custom-popup-label" style="width: 120px;">${displayKey}</span><span class="custom-popup-value">${displayValue}</span></div>`;
  }
  return html;
}

function renderMarkers() {
  if (!markerLayer) return;
  markerLayer.clearLayers();
  
  // Clear marker refs cache
  for (let id in mapMarkers) delete mapMarkers[id];

  const features = store.filteredFeatures;
  let layerBounds = L.latLngBounds();

  features.forEach(feature => {
    const latlng = [feature.geometry.coordinates[1], feature.geometry.coordinates[0]];
    const config = feature.meta.config;
    
    const marker = L.circleMarker(latlng, {
      radius: 6,
      fillColor: config.color,
      color: config.color,
      weight: 1,
      opacity: 0.8,
      fillOpacity: 0.4
    });

    let popupContent = `<div class="custom-popup-title" style="color: ${config.color}">${feature.meta.title}</div>`;
    popupContent += buildPropsHtml(feature.properties);
    popupContent += `<hr style="border-color:#333; margin:8px 0;"/>`;
    popupContent += `<div style="font-size:0.75rem;"><a href="/${feature.id}" target="_blank" style="color:${config.color};text-decoration:none;">🔗 Link to Event</a></div>`;

    marker.bindPopup(popupContent, { maxWidth: 350, minWidth: 280, maxHeight: 400, className: 'custom-leaflet-popup' });
    
    // Set route on click
    marker.on('click', () => {
      if (route.params.id !== feature.id.toString()) {
         router.push({ params: { id: feature.id }});
      }
    });

    marker.on('popupclose', () => {
       if(route.params.id) {
          router.replace({ params: { id: '' } });
       }
    });

    marker.on('mouseover', (e) => e.target.setStyle({ fillColor: config.hoverColor, fillOpacity: 0.9, weight: 2 }));
    marker.on('mouseout', (e) => e.target.setStyle({ fillColor: config.color, fillOpacity: 0.4, weight: 1 }));

    marker.addTo(markerLayer);
    mapMarkers[feature.id] = marker;
    layerBounds.extend(latlng);
  });

  if (features.length > 0 && !route.params.id) {
    if(layerBounds.isValid()){
       map.fitBounds(layerBounds, { padding: [50, 50] });
    }
  }

  // Handle deep link correctly after render
  if(route.params.id) {
     deepLinkTo(route.params.id);
  }
}

function deepLinkTo(id) {
  if(store.loading && store.filteredFeatures.length === 0) return; // ignore initial load 
  nextTick(() => {
    const feat = store.getFeatureById(id);
    if(feat && mapMarkers[feat.id]) {
        const coords = [feat.geometry.coordinates[1], feat.geometry.coordinates[0]];
        map.setView(coords, 18, { animate: true });
        // Give map time to move before opening popup
        setTimeout(() => {
            if(mapMarkers[feat.id]) {
              mapMarkers[feat.id].openPopup();
            }
        }, 500);
    }
  });
}
</script>

<template>
  <div id="wrapper">
    <div id="header">
      <h1>Minneapolis Police Data</h1>
      <p>
        2026 Map View
        <span class="loader-inline" :class="{ 'active': store.loading }"></span>
      </p>

      <div class="filters">
        <input type="date" v-model="store.startDate" aria-label="Start Date" />
        <input type="date" v-model="store.endDate" aria-label="End Date" />
      </div>

      <div id="stats" class="stats-container" v-if="store.counts">
        <div v-for="(dataset, name) in store.counts" :key="name" class="stat-box" :style="{ borderLeft: '4px solid ' + dataset.color }">
          <span class="stat-label">{{ name }}</span>
          <span class="stat-value">{{ dataset.count.toLocaleString() }}</span>
        </div>
      </div>
    </div>
    <div ref="mapRef" id="map"></div>
  </div>
</template>
