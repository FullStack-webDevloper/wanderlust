(() => {
  "use strict";
  const el = document.getElementById("map");
  if (!el || !window.mapboxgl) return;

  const lng = parseFloat(el.dataset.lng);
  const lat = parseFloat(el.dataset.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;

  mapboxgl.accessToken = el.dataset.token;
  const map = new mapboxgl.Map({
    container: el,
    style: "mapbox://styles/mapbox/streets-v12",
    center: [lng, lat],
    zoom: 9,
    cooperativeGestures: true, // two-finger scroll, so the map never traps the page
  });
  map.addControl(new mapboxgl.NavigationControl({ showCompass: false }));

  // setText (not setHTML) so a host's place name can never inject markup.
  new mapboxgl.Marker({ color: "#0D4F57" })
    .setLngLat([lng, lat])
    .setPopup(new mapboxgl.Popup({ offset: 25 }).setText(el.dataset.label || "Stay location"))
    .addTo(map);
})();
