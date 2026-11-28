export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

const MAPLIBRE_VERSION = '5.24.1';
const CDN_PRIMARY_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
const CDN_PRIMARY_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
const CDN_FALLBACK_CSS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
const CDN_FALLBACK_JS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;

export const DEFAULT_MAP_CENTER = {
  latitude: 12.9716,
  longitude: 77.5946,
};

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * Generates self-contained MapLibre GL JS HTML using OpenFreeMap's Liberty style.
 * Supports two modes without requiring any Google Maps API key or billing account:
 * - "tracking": displays fixed animal emergency marker and live-updating rescuer marker.
 * - "picker": displays a draggable/tap-to-move pin for citizen emergency location selection.
 */
export function buildMapLibreHtml({ mode = 'tracking', initialState = {} } = {}) {
  const safeInitial = safeJson({
    mode,
    styleUrl: OPENFREEMAP_STYLE_URL,
    defaultCenter: DEFAULT_MAP_CENTER,
    ...initialState,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link id="ml-css" rel="stylesheet" href="${CDN_PRIMARY_CSS}" crossorigin="anonymous" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background-color: #eef3ee;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #map {
      width: 100%;
      height: 100%;
      touch-action: none;
    }
    .pawsos-pin-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
      user-select: none;
    }
    .pawsos-pin {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      border: 2.5px solid #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      line-height: 1;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.28);
    }
    .pawsos-pin-animal {
      background: #D94B42;
    }
    .pawsos-pin-rescuer {
      background: #0E4B43;
    }
    .pawsos-pin-picker {
      width: 44px;
      height: 44px;
      font-size: 20px;
      background: #D94B42;
    }
    .pawsos-pin-tip {
      width: 0;
      height: 0;
      border-left: 6px solid transparent;
      border-right: 6px solid transparent;
      border-top: 8px solid #D94B42;
      margin-top: -2px;
    }
    .pawsos-pin-tip-rescuer {
      border-top-color: #0E4B43;
    }
    .pawsos-popup-title {
      font-weight: 700;
      font-size: 13px;
      color: #16241F;
      margin-bottom: 2px;
    }
    .pawsos-popup-desc {
      font-size: 12px;
      color: #4B5B55;
      line-height: 1.35;
    }
    .maplibregl-ctrl-top-right {
      top: 46px;
      right: 8px;
    }
    .maplibregl-ctrl-bottom-left {
      bottom: 8px;
      left: 8px;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    (function () {
      var CONFIG = ${safeInitial};
      var map = null;
      var styleLoaded = false;
      var errored = false;
      var userPanned = false;
      var latestState = CONFIG;
      var markers = { animal: null, rescuer: null, picker: null };
      var popups = { animal: null, rescuer: null };

      function postToNative(payload) {
        try {
          if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
            window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          } else if (window.parent && window.parent !== window) {
            window.parent.postMessage(JSON.stringify(payload), '*');
          }
        } catch (e) {
          // ignore bridge error
        }
      }

      function failMap(reason) {
        if (errored) return;
        errored = true;
        postToNative({ type: 'mapError', message: reason || 'Map failed to load' });
      }

      function isValidCoord(c) {
        return (
          c &&
          typeof c.latitude === 'number' &&
          typeof c.longitude === 'number' &&
          isFinite(c.latitude) &&
          isFinite(c.longitude) &&
          c.latitude >= -90 &&
          c.latitude <= 90 &&
          c.longitude >= -180 &&
          c.longitude <= 180
        );
      }

      function createPinElement(variant, emoji) {
        var wrap = document.createElement('div');
        wrap.className = 'pawsos-pin-wrap';

        var circle = document.createElement('div');
        circle.className = 'pawsos-pin pawsos-pin-' + variant;
        circle.textContent = emoji;

        var tip = document.createElement('div');
        tip.className = 'pawsos-pin-tip' + (variant === 'rescuer' ? ' pawsos-pin-tip-rescuer' : '');

        wrap.appendChild(circle);
        wrap.appendChild(tip);
        return wrap;
      }

      function buildPopupNode(title, desc) {
        var box = document.createElement('div');
        var t = document.createElement('div');
        t.className = 'pawsos-popup-title';
        t.textContent = title || '';
        box.appendChild(t);
        if (desc) {
          var d = document.createElement('div');
          d.className = 'pawsos-popup-desc';
          d.textContent = desc;
          box.appendChild(d);
        }
        return box;
      }

      function fitToActiveMarkers(animated) {
        if (!map || CONFIG.mode !== 'tracking') return;
        var coords = [];
        if (isValidCoord(latestState.caseCoord)) coords.push([latestState.caseCoord.longitude, latestState.caseCoord.latitude]);
        if (isValidCoord(latestState.responderCoord)) coords.push([latestState.responderCoord.longitude, latestState.responderCoord.latitude]);

        if (coords.length === 2) {
          var lngs = [coords[0][0], coords[1][0]];
          var lats = [coords[0][1], coords[1][1]];
          var bounds = [
            [Math.min(lngs[0], lngs[1]), Math.min(lats[0], lats[1])],
            [Math.max(lngs[0], lngs[1]), Math.max(lats[0], lats[1])]
          ];
          if (bounds[0][0] === bounds[1][0] && bounds[0][1] === bounds[1][1]) {
            map.easeTo({ center: coords[0], zoom: 16, duration: animated ? 550 : 0 });
            return;
          }
          map.fitBounds(bounds, {
            padding: { top: 72, right: 56, bottom: 72, left: 56 },
            maxZoom: 16.5,
            duration: animated ? 600 : 0
          });
        } else if (coords.length === 1) {
          map.easeTo({
            center: coords[0],
            zoom: 15.2,
            duration: animated ? 550 : 0
          });
        }
      }

      function upsertTrackingMarker(key, variant, emoji, coord, title, desc) {
        if (!map) return;
        if (!isValidCoord(coord)) {
          if (markers[key]) {
            markers[key].remove();
            markers[key] = null;
          }
          return;
        }
        var lngLat = [coord.longitude, coord.latitude];
        if (!popups[key]) {
          popups[key] = new window.maplibregl.Popup({ offset: 24, closeButton: false });
        }
        popups[key].setDOMContent(buildPopupNode(title, desc));

        if (!markers[key]) {
          markers[key] = new window.maplibregl.Marker({
            element: createPinElement(variant, emoji),
            anchor: 'bottom'
          })
            .setLngLat(lngLat)
            .setPopup(popups[key])
            .addTo(map);
        } else {
          markers[key].setLngLat(lngLat);
        }
      }

      function applyTrackingState(nextState, animated) {
        latestState = Object.assign({}, latestState, nextState || {});
        if (!map || !styleLoaded) return;

        upsertTrackingMarker(
          'animal',
          'animal',
          '🐾',
          latestState.caseCoord,
          latestState.caseTitle || "Animal's Reported Location",
          latestState.caseDesc || 'Reported emergency site'
        );

        upsertTrackingMarker(
          'rescuer',
          'rescuer',
          '🚑',
          latestState.responderCoord,
          latestState.responderTitle || "Rescuer's Live Location",
          latestState.responderDesc || 'Rescuer on the way'
        );

        if (!userPanned) {
          fitToActiveMarkers(animated !== false);
        }
      }

      function emitSelectedPin(lngLat) {
        if (!lngLat) return;
        var lat = Number(Number(lngLat.lat).toFixed(6));
        var lon = Number(Number(lngLat.lng).toFixed(6));
        postToNative({ type: 'pinSelected', latitude: lat, longitude: lon });
      }

      function setPickerPin(coord, recenter) {
        if (!map || !isValidCoord(coord)) return;
        var lngLat = [coord.longitude, coord.latitude];
        if (!markers.picker) {
          markers.picker = new window.maplibregl.Marker({
            element: createPinElement('picker', '📍'),
            anchor: 'bottom',
            draggable: true
          })
            .setLngLat(lngLat)
            .addTo(map);

          markers.picker.on('dragend', function () {
            emitSelectedPin(markers.picker.getLngLat());
          });
        } else {
          markers.picker.setLngLat(lngLat);
        }
        if (recenter !== false) {
          map.easeTo({ center: lngLat, zoom: Math.max(map.getZoom(), 15.5), duration: 450 });
        }
      }

      window.__pawSOS = {
        updateState: function (nextState) {
          if (CONFIG.mode === 'tracking') {
            applyTrackingState(nextState, true);
          } else if (nextState && isValidCoord(nextState.pinCoord)) {
            setPickerPin(nextState.pinCoord, nextState.recenter !== false);
          }
        },
        center: function () {
          userPanned = false;
          if (CONFIG.mode === 'tracking') {
            fitToActiveMarkers(true);
          } else if (markers.picker) {
            map.easeTo({ center: markers.picker.getLngLat(), zoom: 16, duration: 500 });
          }
        },
        focusAnimal: function () {
          if (!map || !isValidCoord(latestState.caseCoord)) return;
          userPanned = true;
          map.easeTo({
            center: [latestState.caseCoord.longitude, latestState.caseCoord.latitude],
            zoom: 16,
            duration: 500
          });
        },
        focusRescuer: function () {
          if (!map || !isValidCoord(latestState.responderCoord)) return;
          userPanned = true;
          map.easeTo({
            center: [latestState.responderCoord.longitude, latestState.responderCoord.latitude],
            zoom: 16,
            duration: 500
          });
        },
        setPin: function (coord) {
          if (CONFIG.mode === 'picker' && isValidCoord(coord)) {
            setPickerPin(coord, coord.recenter !== false);
          }
        }
      };

      function initMap() {
        if (!window.maplibregl) {
          failMap('MapLibre GL JS unavailable');
          return;
        }
        try {
          var startCoord =
            (CONFIG.mode === 'picker' && isValidCoord(CONFIG.pinCoord) && CONFIG.pinCoord) ||
            (isValidCoord(CONFIG.caseCoord) && CONFIG.caseCoord) ||
            (isValidCoord(CONFIG.responderCoord) && CONFIG.responderCoord) ||
            CONFIG.defaultCenter;

          map = new window.maplibregl.Map({
            container: 'map',
            style: CONFIG.styleUrl,
            center: [startCoord.longitude, startCoord.latitude],
            zoom: CONFIG.mode === 'picker' ? 15.5 : 13.5,
            attributionControl: false
          });

          map.addControl(new window.maplibregl.AttributionControl({ compact: true }), 'bottom-left');
          if (CONFIG.mode === 'picker') {
            map.addControl(new window.maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'top-right');
          }

          map.on('dragstart', function () {
            if (!userPanned) {
              userPanned = true;
              postToNative({ type: 'userPan' });
            }
          });

          map.on('zoomstart', function (e) {
            if (e && e.originalEvent && !userPanned) {
              userPanned = true;
              postToNative({ type: 'userPan' });
            }
          });

          if (CONFIG.mode === 'picker') {
            map.on('click', function (e) {
              if (!e || !e.lngLat) return;
              setPickerPin({ latitude: e.lngLat.lat, longitude: e.lngLat.lng }, false);
              emitSelectedPin(e.lngLat);
            });
          }

          map.on('error', function (evt) {
            if (!styleLoaded) {
              var msg = (evt && evt.error && evt.error.message) || 'Map style or tile load failed';
              failMap(msg);
            }
          });

          map.once('load', function () {
            styleLoaded = true;
            if (CONFIG.mode === 'tracking') {
              applyTrackingState(latestState, false);
            } else {
              var initialPin = isValidCoord(CONFIG.pinCoord) ? CONFIG.pinCoord : startCoord;
              setPickerPin(initialPin, false);
            }
            postToNative({ type: 'mapReady' });
          });
        } catch (err) {
          failMap(err && err.message ? err.message : 'Unable to initialize MapLibre');
        }
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        failMap('Device appears offline');
        return;
      }

      function loadScript(src, onOk, onErr) {
        var s = document.createElement('script');
        s.src = src;
        s.crossOrigin = 'anonymous';
        s.onload = onOk;
        s.onerror = onErr;
        document.head.appendChild(s);
      }

      function ensureFallbackCss() {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '${CDN_FALLBACK_CSS}';
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }

      loadScript(
        '${CDN_PRIMARY_JS}',
        initMap,
        function () {
          ensureFallbackCss();
          loadScript('${CDN_FALLBACK_JS}', initMap, function () {
            failMap('Unable to load MapLibre GL JS scripts');
          });
        }
      );
    })();
  </script>
</body>
</html>`;
}
