/* Mappa autonoma Charlie & Luna: niente tasselli o servizi esterni.
   Disegna in SVG (d3 + topojson-client, nella cartella vendor) i confini
   salvati in geo/mappa.json e le lucine degli animali.
   Espone window.MapHelpers con la stessa firma usata dalla pagina:
   loadBoundaries(url) e mountMap(container, options, onUnavailable). */
(function () {
  "use strict";
  var MX = { AGU: "AGS", BCN: "BC", BCS: "BCS", CAM: "CAM", CHP: "CHIS", CHH: "CHIH",
    DIF: "CDMX", CMX: "CDMX", COA: "COAH", COL: "COL", DUR: "DGO", MEX: "MEX", GUA: "GTO",
    GRO: "GRO", HID: "HGO", JAL: "JAL", MIC: "MICH", MOR: "MOR", NAY: "NAY", NLE: "NL",
    OAX: "OAX", PUE: "PUE", QUE: "QRO", ROO: "QROO", SLP: "SLP", SIN: "SIN", SON: "SON",
    TAB: "TAB", TAM: "TAMPS", TLA: "TLAX", VER: "VER", YUC: "YUC", ZAC: "ZAC" };
  var COUNTRY = { US: "United States", CA: "Canada", MX: "Mexico" };
  var loaded = null;

  function loadBoundaries(url) {
    if (!window.d3 || !window.topojson) return Promise.resolve(null);
    return fetch(url).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (topo) {
        if (!topo) return null;
        var countries = topojson.feature(topo, topo.objects.countries);
        var admin1 = topojson.feature(topo, topo.objects.admin1);
        var us = [], extra = [];
        countries.features.forEach(function (f) {
          f.properties = { iso_2: f.properties.iso2, name: f.properties.nm };
        });
        admin1.features.forEach(function (f) {
          var p = f.properties, sub = String(p.iso || "").split("-")[1] || "";
          var code = p.cc === "MX" ? MX[sub] : sub;
          if (!code) return;
          f.properties = { country: COUNTRY[p.cc], code: code, name: p.nm, postal_cod: code };
          (p.cc === "US" ? us : extra).push(f);
        });
        loaded = {
          countries: { type: "FeatureCollection", features: countries.features },
          us: { type: "FeatureCollection", features: us },
          extra: { type: "FeatureCollection", features: extra }
        };
        return loaded;
      })
      .catch(function () { return null; });
  }

  function mountMap(container, options, onUnavailable) {
    if (!loaded || !window.d3) { onUnavailable(); return null; }
    var d3 = window.d3;
    var places = options.places || [];
    var keyOf = function (country, code) { return country + "|" + code; };
    var indexByKey = {};
    places.forEach(function (p, i) {
      indexByKey[keyOf(p.country, p.code)] = i;
      if (p.level === "country") indexByKey["ISO|" + p.code] = i;
    });
    var NOT_ZONE = { US: 1, CA: 1, MX: 1 };   /* drawn by their states/provinces */
    var zones = [];
    loaded.countries.features.forEach(function (f) {
      var i = indexByKey["ISO|" + f.properties.iso_2];
      zones.push({ f: f, base: true, idx: NOT_ZONE[f.properties.iso_2] ? undefined : i });
    });
    loaded.us.features.concat(loaded.extra.features).forEach(function (f) {
      zones.push({ f: f, base: false, idx: indexByKey[keyOf(f.properties.country, f.properties.code)] });
    });

    var W = container.clientWidth || 360, H = container.clientHeight || 420;
    container.innerHTML = "";
    container.style.position = "relative";
    container.style.touchAction = "none";
    var svg = d3.select(container).append("svg")
      .attr("width", "100%").attr("height", "100%")
      .attr("viewBox", "0 0 " + W + " " + H)
      .style("display", "block").style("cursor", "grab");
    var defs = svg.append("defs");
    var grad = defs.append("radialGradient").attr("id", "cl-ocean").attr("cx", "50%").attr("cy", "40%").attr("r", "75%");
    grad.append("stop").attr("offset", "0%").attr("stop-color", "#0d1830");
    grad.append("stop").attr("offset", "100%").attr("stop-color", "#04070c");
    var blur = defs.append("filter").attr("id", "cl-glow").attr("x", "-200%").attr("y", "-200%").attr("width", "500%").attr("height", "500%");
    blur.append("feGaussianBlur").attr("stdDeviation", 1.6);
    svg.append("rect").attr("width", W).attr("height", H).attr("fill", "url(#cl-ocean)");

    var projection = d3.geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" });
    var path = d3.geoPath(projection);
    var g = svg.append("g");
    g.append("path").datum(d3.geoGraticule10()).attr("d", path)
      .attr("fill", "none").attr("stroke", "rgba(120,150,190,0.07)").attr("stroke-width", 0.5)
      .attr("vector-effect", "non-scaling-stroke");

    function isLit(z) { var p = places[z.idx]; return !!(p && p.dogs && p.dogs.length); }
    var selected = null;
    var zoneSel = g.append("g").selectAll("path").data(zones).join("path")
      .attr("d", function (z) { return path(z.f); })
      .attr("vector-effect", "non-scaling-stroke")
      .style("cursor", function (z) { return z.idx === undefined ? "default" : "pointer"; });
    function paintZones() {
      zoneSel
        .attr("fill", function (z) {
          if (z.idx !== undefined && z.idx === selected) return "rgba(255,180,84,0.20)";
          if (isLit(z)) return "#2a2418";
          return z.base ? "#141e2c" : "#172233";
        })
        .attr("stroke", function (z) {
          if (z.idx !== undefined && z.idx === selected) return "#ffb454";
          return z.base ? "rgba(150,175,205,0.30)" : "rgba(170,195,220,0.42)";
        })
        .attr("stroke-width", function (z) { return z.idx === selected && z.idx !== undefined ? 1.4 : 0.6; });
    }
    paintZones();

    /* Lights: one tiny point per pet, from the page's "pet-lights" overlay. */
    var lightsData = [];
    (options.overlays || []).forEach(function (o) {
      if (o.id === "pet-lights" && o.data && o.data.features) lightsData = o.data.features;
    });
    var lightG = g.append("g").style("pointer-events", "visiblePainted");
    var lights = lightG.selectAll("g").data(lightsData).join("g")
      .attr("transform", function (f) {
        var xy = projection(f.geometry.coordinates);
        return xy ? "translate(" + xy[0] + "," + xy[1] + ")" : "translate(-999,-999)";
      });
    /* Soft breathing: each light fades dark -> very bright -> dark in a loop,
       with its own speed and phase, so a place with many pets always looks lit. */
    if (!document.getElementById("cl-breathe")) {
      var st = document.createElement("style");
      st.id = "cl-breathe";
      st.textContent =
        "@keyframes cl-breathe{0%,100%{opacity:.12}50%{opacity:1}}" +
        ".cl-light{animation:cl-breathe var(--dur,5s) ease-in-out infinite;animation-delay:var(--del,0s)}" +
        "@media (prefers-reduced-motion: reduce){.cl-light{animation:none;opacity:.85}}";
      document.head.appendChild(st);
    }
    lights.attr("class", "cl-light").each(function () {
      var dur = 3.5 + Math.random() * 4;            /* 3.5–7.5 s per cycle */
      this.style.setProperty("--dur", dur.toFixed(2) + "s");
      this.style.setProperty("--del", (-Math.random() * dur).toFixed(2) + "s");
    });
    function cat(f) { return f.properties && f.properties.species === "cat"; }
    function amb(f) { return f.properties && f.properties.ambassador == 1; }
    var glow = lights.append("circle").attr("filter", "url(#cl-glow)")
      .attr("fill", function (f) { return cat(f) ? "#14d8c4" : "#ff9a3d"; })
      .attr("opacity", function (f) { return amb(f) ? 0.8 : 0.7; });
    var core = lights.append("circle")
      .attr("fill", function (f) {
        return cat(f) ? (amb(f) ? "#e6fffa" : "#7ef0e2") : (amb(f) ? "#fff3d6" : "#ffd9a0");
      })
      .attr("stroke", function (f) { return amb(f) ? (cat(f) ? "#2ee6d6" : "#ffb454") : "none"; });

    function sizeLights(k) {
      var s = 1 + Math.log2(Math.max(1, k)) * 0.45;   /* grows gently on screen */
      glow.attr("r", function (f) { return (amb(f) ? 4.2 : 3.2) * s / k; });
      core.attr("r", function (f) { return (amb(f) ? 2.1 : 1.4) * s / k; })
        .attr("stroke-width", 1 / k);
    }

    /* Tooltip */
    var tip = d3.select(container).append("div")
      .style("position", "absolute").style("pointer-events", "none").style("display", "none")
      .style("background", "rgba(8,12,20,0.92)").style("color", "#eef3fa")
      .style("font", "500 12px/1.3 'DM Sans', system-ui, sans-serif")
      .style("padding", "6px 9px").style("border-radius", "8px")
      .style("border", "1px solid rgba(255,255,255,0.12)").style("max-width", "220px")
      .style("z-index", 3);
    function showTip(ev, text) {
      if (!text) { tip.style("display", "none"); return; }
      var r = container.getBoundingClientRect();
      tip.text(text).style("display", "block")
        .style("left", Math.min(r.width - 230, ev.clientX - r.left + 12) + "px")
        .style("top", (ev.clientY - r.top + 12) + "px");
    }
    var tooltip = options.tooltip || function () { return ""; };
    zoneSel.on("pointermove", function (ev, z) {
      if (z.idx === undefined) { tip.style("display", "none"); return; }
      var p = places[z.idx];
      showTip(ev, tooltip({ properties: { name: p.name, dogCount: p.dogs ? p.dogs.length : 0 } }));
    }).on("pointerleave", function () { tip.style("display", "none"); });
    lights.on("pointermove", function (ev, f) { showTip(ev, tooltip(f)); })
      .on("pointerleave", function () { tip.style("display", "none"); });

    zoneSel.on("click", function (ev, z) {
      if (z.idx === undefined) return;
      selected = z.idx; paintZones();
      if (options.onSelectPlace) options.onSelectPlace(z.idx);
    });

    /* Pan and pinch-zoom */
    var zoom = d3.zoom().scaleExtent([1, 60])
      .translateExtent([[-W * 0.25, -H * 0.25], [W * 1.25, H * 1.25]])
      .on("start", function () { svg.style("cursor", "grabbing"); })
      .on("end", function () { svg.style("cursor", "grab"); })
      .on("zoom", function (ev) { g.attr("transform", ev.transform); sizeLights(ev.transform.k); });
    svg.call(zoom).on("dblclick.zoom", null);
    /* Start a little closer on tall phone screens so the map fills the box. */
    var sphere = path.bounds({ type: "Sphere" });
    var k0 = Math.max(1, Math.min(1.9, (H / (sphere[1][1] - sphere[0][1])) * 0.7));
    var c0 = projection(W < 600 ? [-35, 28] : [options.center ? options.center.lng : 8, options.center ? options.center.lat : 24]);
    svg.call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(k0).translate(-c0[0], -c0[1]));
    sizeLights(k0);

    /* + / − buttons for desktop */
    var ctr = d3.select(container).append("div").style("position", "absolute")
      .style("right", "10px").style("top", "10px").style("display", "flex")
      .style("flex-direction", "column").style("gap", "6px").style("z-index", 3);
    [["+", 1.8], ["−", 1 / 1.8]].forEach(function (b) {
      ctr.append("button").attr("type", "button").attr("aria-label", b[0] === "+" ? "Zoom in" : "Zoom out")
        .text(b[0]).style("width", "34px").style("height", "34px").style("border-radius", "9px")
        .style("border", "1px solid rgba(255,255,255,0.16)").style("background", "rgba(10,16,26,0.85)")
        .style("color", "#eef3fa").style("font", "600 18px system-ui").style("cursor", "pointer")
        .on("click", function () { svg.transition().duration(300).call(zoom.scaleBy, b[1]); });
    });

    function selectPlace(index) {
      selected = index; paintZones();
      var p = places[index]; if (!p) return;
      var hit = zones.filter(function (z) { return z.idx === index; })[0];
      var bb = hit ? path.bounds(hit.f) : null;
      var t;
      if (bb && isFinite(bb[0][0])) {
        var dx = bb[1][0] - bb[0][0], dy = bb[1][1] - bb[0][1];
        var k = Math.max(1, Math.min(40, 0.7 / Math.max(dx / W, dy / H)));
        t = d3.zoomIdentity.translate(W / 2, H / 2).scale(k)
          .translate(-(bb[0][0] + bb[1][0]) / 2, -(bb[0][1] + bb[1][1]) / 2);
      } else {
        var xy = projection([p.lng, p.lat]);
        if (!xy) return;
        t = d3.zoomIdentity.translate(W / 2, H / 2).scale(8).translate(-xy[0], -xy[1]);
      }
      svg.transition().duration(650).call(zoom.transform, t);
    }
    return { selectPlace: selectPlace };
  }

  window.MapHelpers = { loadBoundaries: loadBoundaries, mountMap: mountMap };
})();
