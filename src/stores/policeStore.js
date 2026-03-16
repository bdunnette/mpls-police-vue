import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

const DATA_SOURCES = [
  {
    url: "https://services.arcgis.com/afSMGVsC7QlRK1kZ/arcgis/rest/services/Police_Incidents_2026/FeatureServer/0/query?outFields=*&where=1%3D1&f=geojson",
    color: "#38bdf8",
    hoverColor: "#7dd3fc",
    typeTitle: "Incident"
  },
  {
    url: "https://services.arcgis.com/afSMGVsC7QlRK1kZ/arcgis/rest/services/Police_Use_of_Force/FeatureServer/0/query?outFields=*&where=1%3D1&f=geojson",
    color: "#ef4444",
    hoverColor: "#fca5a5",
    typeTitle: "Use of Force"
  },
  {
    url: "https://services.arcgis.com/afSMGVsC7QlRK1kZ/arcgis/rest/services/Police_Stop_Data/FeatureServer/0/query?outFields=*&where=1%3D1&f=geojson",
    color: "#10b981",
    hoverColor: "#6ee7b7",
    typeTitle: "Police Stop"
  }
];

function extractTitle(props, typeTitle) {
  if (typeTitle === 'Incident') return props.offense || props.Offense || 'Incident';
  if (typeTitle === 'Use of Force') return props.ForceType || props.forceType || props.SubjectRole || 'Use of Force Event';
  return props.Problem || props.problem || props.Reason || 'Police Stop';
}

function getFeatureDate(props) {
  const rawDate = props.reportedDate || props.ReportedDate || props.beginDate || props.BeginDate || props.lastUpdateDateETL || props.LastUpdateDateETL || props.responseDate || props.lastUpdateDate;
  if (rawDate && typeof rawDate === 'number' && rawDate > 100000) {
    return rawDate;
  }
  return null;
}

export const usePoliceStore = defineStore('policeData', () => {
  const rawDatasets = ref({});
  const loading = ref(false);
  
  // Dates
  const today = new Date();
  const ninetyAgo = new Date();
  ninetyAgo.setDate(today.getDate() - 90);
  
  const startDate = ref(ninetyAgo.toISOString().split('T')[0]);
  const endDate = ref(today.toISOString().split('T')[0]);

  // Actions
  async function loadData() {
    loading.value = true;
    const promises = DATA_SOURCES.map(async (config) => {
      try {
        const response = await fetch(config.url);
        const geojsonData = await response.json();
        
        // Add metadata to features for easier rendering
        geojsonData.features.forEach(f => {
          f.meta = {
            config,
            title: extractTitle(f.properties, config.typeTitle),
            date: getFeatureDate(f.properties)
          };
          // Try to find a unique ID
          f.id = f.properties.caseNumber || f.properties.CaseNumber || f.properties.OBJECTID || String(Math.random());
        });

        rawDatasets.value[config.typeTitle] = {
          config,
          data: geojsonData
        };
      } catch (err) {
        console.error('Failed fetching', config.typeTitle, err);
      }
    });

    await Promise.allSettled(promises);
    loading.value = false;
  }
  
  // Background polling
  function startBackgroundRefresh() {
    setInterval(() => {
        // silent fetch in background
        loadData();
    }, 5 * 60 * 1000); // refresh every 5 mins
  }

  // Getters
  const filteredFeatures = computed(() => {
    let features = [];
    const startObj = new Date(startDate.value).getTime();
    let endObj = new Date(endDate.value);
    endObj.setHours(23, 59, 59, 999);
    const end = endObj.getTime();

    for (const type in rawDatasets.value) {
      if(!rawDatasets.value[type] || !rawDatasets.value[type].data) continue;
      const items = rawDatasets.value[type].data.features;
      const valid = items.filter(f => {
        if (!f.geometry || !f.geometry.coordinates) return false;
        const [lng, lat] = f.geometry.coordinates;
        if (lat === 0 || lng === 0) return false;
        
        const fd = f.meta.date;
        if (fd && type !== 'Use of Force') {
          if (fd < startObj || fd > end) return false;
        }
        return true;
      });
      features.push(...valid);
    }
    return features;
  });

  const counts = computed(() => {
    const countsDict = {};
    for (const ds of DATA_SOURCES) {
       countsDict[ds.typeTitle] = { count: 0, color: ds.color };
    }
    filteredFeatures.value.forEach(f => {
      if(countsDict[f.meta.config.typeTitle]) {
        countsDict[f.meta.config.typeTitle].count++;
      }
    });
    return countsDict;
  });

  // Deeplink specific
  function getFeatureById(id) {
    if(!id) return null;
    return filteredFeatures.value.find(f => f.id.toString() === id.toString());
  }

  return { rawDatasets, loading, startDate, endDate, counts, filteredFeatures, loadData, startBackgroundRefresh, getFeatureById };
});
