// bsearch-based array element check
function contains(array, elem) {
  let min = 0,
    max = array.length;

  while (min < max) {
    const i = min + Math.floor((max - min) / 2);
    const cur = array[i];

    if (cur === elem) return true;
    else if (cur < elem) min = i + 1;
    else max = i;
  }

  return false;
}

const signKinds = {
  sign: {
    iconSize: [26, 28],
    popupAnchor: [0, -20],
  },
  wall_sign: {
    iconSize: [26, 18],
    popupAnchor: [0, -15],
  },
  hanging_sign: {
    iconSize: [28, 24],
    popupAnchor: [0, -18],
  },
  hanging_wall_sign: {
    iconSize: [28, 28],
    popupAnchor: [0, -20],
  },
};

const params = {};
const signIcons = {};
const markers = {};

let updateHash = () => {};

function coordKey(coords) {
  if (!coords) return null;

  return `${coords[0]},${coords[1]}`;
}

function getMarker(coords) {
  return markers[coordKey(coords)];
}

function signIcon(material, kind) {
  function createSignIcon(material, kind) {
    const { iconSize, popupAnchor } = signKinds[kind];

    return L.icon({
      iconUrl: `assets/images/icon/${material}_${kind}.png`,
      iconSize,
      popupAnchor,
      shadowUrl: `assets/images/icon/shadow_${kind}.png`,
      shadowSize: [iconSize[0] + 8, iconSize[1] + 8],
      className: "overzoomed",
    });
  }

  let icons = (signIcons[material] ??= {});
  return (icons[kind] ??= createSignIcon(material, kind));
}

const MinedMapLayer = L.TileLayer.extend({
  initialize: function (mipmaps, layer) {
    L.TileLayer.prototype.initialize.call(this, "", {
      detectRetina: true,
      tileSize: 512,
      zoomReverse: true,
      minZoom: -(mipmaps.length - 1),
      maxZoom: 0,
      attribution: "",
    });

    this.className = "bg-base-100";

    this.options.maxNativeZoom = this.options.maxZoom;
    this.options.maxZoom = undefined;

    this.mipmaps = mipmaps;
    this.layer = layer;
  },

  createTile: function (coords, done) {
    const tile = L.TileLayer.prototype.createTile.call(this, coords, done);

    if (coords.z - this.options.zoomOffset >= 0)
      L.DomUtil.addClass(tile, "overzoomed");
    L.DomUtil.addClass(tile, "bg-base-100");
    return tile;
  },

  getTileUrl: function (coords) {
    const pathname = parsePathName();
    let z = -coords.z + this.options.zoomOffset;
    if (z < 0) z = 0;

    const mipmap = this.mipmaps[z];

    if (
      coords.x < mipmap.bounds.minX ||
      coords.x > mipmap.bounds.maxX ||
      coords.y < mipmap.bounds.minZ ||
      coords.y > mipmap.bounds.maxZ ||
      !contains(mipmap.regions[coords.y] || [], coords.x)
    )
      return L.Util.emptyImageUrl;

    return (
      "assets/data/" +
      pathname.data +
      "/" +
      this.layer +
      "/" +
      z +
      "/r." +
      coords.x +
      "." +
      coords.y +
      ".png"
    );
  },
});

// Coordonnées en bas à gauche : celles du curseur, ou du centre de la carte quand le curseur n'est pas dessus (et
// sur écran tactile) ; dans le Nether, l'équivalent à la surface (× 8). Un clic copie « x z ».
const CoordControl = L.Control.extend({
  options: { position: "bottomleft", nether: false },

  onAdd: function (map) {
    this._map = map;
    const container = L.DomUtil.create("div", "leaflet-control carte-coords bg-base-200 rounded-box rounded-3xl shadow");
    const bouton = L.DomUtil.create("button", "carte-coords-bouton", container);
    bouton.type = "button";
    bouton.title = "Copier les coordonnées";
    bouton.innerHTML =
      '<i class="carte-coords-icone fa-solid fa-crosshairs"></i>' +
      '<span class="carte-coords-axe">X</span><span class="carte-coords-valeur" data-axe="x"></span>' +
      '<span class="carte-coords-axe">Z</span><span class="carte-coords-valeur" data-axe="z"></span>' +
      '<span class="carte-coords-surface hidden"></span>' +
      '<i class="carte-coords-copie fa-regular fa-copy"></i>';
    this._icone = bouton.querySelector(".carte-coords-icone");
    this._x = bouton.querySelector('[data-axe="x"]');
    this._z = bouton.querySelector('[data-axe="z"]');
    this._surface = bouton.querySelector(".carte-coords-surface");
    this._copie = bouton.querySelector(".carte-coords-copie");
    if (this.options.nether) this._surface.classList.remove("hidden");

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.on(bouton, "click", () => this._copier());

    this._surCarte = false;
    this._onMove = (e) => {
      this._surCarte = true;
      this._afficher(e.latlng, true);
    };
    this._onOut = () => {
      this._surCarte = false;
      this._afficher(map.getCenter(), false);
    };
    this._onCentre = () => {
      if (!this._surCarte) this._afficher(map.getCenter(), false);
    };
    map.on("mousemove", this._onMove);
    map.on("mouseout", this._onOut);
    map.on("move", this._onCentre);
    this._afficher(map.getCenter(), false);
    return container;
  },

  onRemove: function (map) {
    map.off("mousemove", this._onMove);
    map.off("mouseout", this._onOut);
    map.off("move", this._onCentre);
  },

  // Gardée pour les appels existants : affiche une position en blocs (x, z)
  update: function (x, z) {
    if (!this._map) return;
    this._afficher(L.latLng(-z, x), true);
  },

  _afficher: function (latlng, curseur) {
    const x = Math.floor(latlng.lng);
    const z = Math.floor(-latlng.lat);
    this._valeurs = { x, z };
    // Sans séparateur de milliers (« -5 239 » se lirait comme deux nombres), avec le vrai signe moins
    const nombre = (n) => String(n).replace("-", "\u2212");
    this._x.textContent = nombre(x);
    this._z.textContent = nombre(z);
    if (this.options.nether) this._surface.textContent = `Surface ${nombre(x * 8)} / ${nombre(z * 8)}`;
    // Curseur : viseur ; centre de la carte : cible
    this._icone.className = "carte-coords-icone fa-solid " + (curseur ? "fa-crosshairs" : "fa-location-crosshairs");
    this._icone.title = curseur ? "Position du curseur" : "Centre de la carte";
  },

  _copier: function () {
    if (!this._valeurs || !navigator.clipboard) return;
    navigator.clipboard.writeText(`${this._valeurs.x} ${this._valeurs.z}`).then(() => {
      this._copie.className = "carte-coords-copie fa-solid fa-check";
      clearTimeout(this._minuteur);
      this._minuteur = setTimeout(() => {
        this._copie.className = "carte-coords-copie fa-regular fa-copy";
      }, 1200);
    });
  },
});

// Vue mobile (écran de 640 px ou moins) : ouvrir la recherche, la légende ou le sélecteur de calques referme les
// deux autres, qui se recouvriraient sur un écran étroit
function panneauxExclusifs({ recherche, legende, layersControl }) {
  const mobile = window.matchMedia("(max-width: 640px)");
  const details = legende?.getContainer()?.querySelector("details") ?? null;
  const calques = layersControl.getContainer();
  const input = recherche._input;

  const fermer = (sauf) => {
    if (!mobile.matches) return;
    if (sauf !== "recherche" && document.activeElement === input) input.blur();
    if (sauf !== "legende" && details?.open) details.open = false;
    if (sauf !== "calques" && calques.classList.contains("leaflet-control-layers-expanded")) layersControl.collapse();
  };

  input.addEventListener("focus", () => fermer("recherche"));
  details?.addEventListener("toggle", () => {
    if (details.open) fermer("legende");
  });
  new MutationObserver(() => {
    if (calques.classList.contains("leaflet-control-layers-expanded")) fermer("calques");
  }).observe(calques, { attributes: true, attributeFilter: ["class"] });
}

const parseHash = function () {
  const args = {};

  if (window.location.hash) {
    const parts = window.location.hash.substring(1).split("&");

    for (const part of parts) {
      const key_value = part.split("=");
      const key = key_value[0],
        value = key_value.slice(1).join("=");

      args[key] = value;
    }
  }

  return args;
};

const colors = {
  black: "#000000",
  dark_blue: "#0000AA",
  dark_green: "#00AA00",
  dark_aqua: "#00AAAA",
  dark_red: "#AA0000",
  dark_purple: "#AA00AA",
  gold: "#FFAA00",
  gray: "#AAAAAA",
  dark_gray: "#555555",
  blue: "#5555FF",
  green: "#55FF55",
  aqua: "#55FFFF",
  red: "#FF5555",
  light_purple: "#FF55FF",
  yellow: "#FFFF55",
  white: "#FFFFFF",
};

function formatSignLine(line) {
  const el = document.createElement("span");
  el.style.whiteSpace = "pre";

  for (const span of line) {
    const child = document.createElement("span");
    child.textContent = span.text;

    const color = colors[span.color ?? "black"] || colors["black"];

    if (span.bold) child.style.fontWeight = "bold";
    if (span.italic) child.style.fontStyle = "italic";

    child.style.textDecoration = "";
    if (span.underlined) child.style.textDecoration += " underline";
    if (span.strikethrough) child.style.textDecoration += " line-through";

    child.style.color = color;
    if (span.obfuscated) {
      child.style.backgroundColor = color;
      child.className = "obfuscated";
    }

    el.appendChild(child);
  }
  return el;
}

function createSign(sign, back) {
  // standing signs
  function px(base) {
    const scale = 11;
    return base * scale + "px";
  }
  // hanging signs
  function pxh(base) {
    const scale = 16;
    return base * scale + "px";
  }

  const sizes = {
    sign: {
      width: px(24),
      height: px(12),
      paddingTop: px(0),
      paddingBottom: px(14),
    },
    wall_sign: {
      width: px(24),
      height: px(12),
      paddingTop: px(0),
      paddingBottom: px(0),
    },
    hanging_sign: {
      width: pxh(16),
      height: pxh(10),
      paddingTop: pxh(4),
      paddingBottom: pxh(0),
    },
    hanging_wall_sign: {
      width: pxh(16),
      height: pxh(10),
      paddingTop: pxh(6),
      paddingBottom: pxh(0),
    },
  };
  const size = sizes[sign.kind];

  const wrapper = document.createElement("div");
  wrapper.classList = "sign-wrapper";

  const title = document.createElement("div");
  title.classList = "sign-title";
  title.textContent = `Sign at ${sign.x}/${sign.y}/${sign.z}`;
  if (back) title.textContent += " (back)";
  title.textContent += ":";

  wrapper.appendChild(title);

  const container = document.createElement("div");
  container.style.width = size.width;
  container.style.height = size.height;
  container.style.paddingTop = size.paddingTop;
  container.style.paddingBottom = size.paddingBottom;
  container.style.backgroundImage = `url(assets/images/bg/${sign.material}_${sign.kind}.png)`;
  container.classList = "sign-container overzoomed";

  const content = document.createElement("div");
  content.classList = "sign-content";

  let text = [];
  if (!back && sign.front_text) text = sign.front_text;
  else if (back && sign.back_text) text = sign.back_text;

  for (const line of text) {
    content.appendChild(formatSignLine(line));
    content.appendChild(document.createElement("br"));
  }

  container.appendChild(content);
  wrapper.appendChild(container);

  return wrapper;
}

async function loadSigns(signLayer) {
  const pathname = parsePathName();
  const response = await fetch(
    "assets/data/" + pathname.data + "/entities.json",
    { cache: "no-store" }
  );
  const res = await response.json();

  const groups = {};

  // Group signs by x,z coordinates
  for (const sign of res.signs) {
    const key = coordKey([sign.x, sign.z]);
    const group = (groups[key] ??= []);
    group.push(sign);
  }

  for (const [key, group] of Object.entries(groups)) {
    const el = document.createElement("div");

    let material;
    let kind;

    // Sort from top to bottom
    group.sort((a, b) => b.y - a.y);

    for (const sign of group) {
      el.appendChild(createSign(sign, false));

      if (sign.back_text) el.appendChild(createSign(sign, true));

      material ??= sign.material;
      kind ??= sign.kind;
    }

    // Default material
    material ??= "oak";

    const [x, z] = key.split(",").map((i) => +i);

    const popup = L.popup().setContent(el);

    popup.on("add", () => {
      params.marker = [x, z];
      updateHash();
    });
    popup.on("remove", () => {
      params.marker = null;
      updateHash();
    });

    const marker = L.marker([-z - 0.5, x + 0.5], {
      icon: signIcon(material, kind),
    })
      .addTo(signLayer)
      .bindPopup(popup);

    markers[coordKey([x, z])] = marker;

    if (params.marker && x === params.marker[0] && z === params.marker[1])
      marker.openPopup();
  }
}

// Dessine les polygones et marqueurs d'un calque (layers/*.js) sur la carte ou dans un groupe de calques. Les lieux
// d'un élément (`recherche`) sont inscrits pour la recherche « Aller à… » (ui/outils.js)
function drawJson(json, target) {
  let subdata, layer;
  for (let one in json.polygons) {
    subdata = json.polygons[one];
    layer = null;
    switch (subdata.type) {
      case "Circle":
        layer = L.circle(JSON.parse(subdata.coords)[0], {
          color: subdata.color,
          fillColor: subdata.color,
          fillOpacity: 0.2,
          radius: JSON.parse(subdata.coords)[1],
        })
          .addTo(target)
          .bindPopup(withZoneColor(subdata.popup, subdata.color), { className: "customPopup" });
        break;

      case "Rectangle":
      case "Polygon":
      case "Line":
        layer = L.polygon(JSON.parse(subdata.coords), { color: subdata.color, ...subdata.style })
          .addTo(target)
          .bindPopup(withZoneColor(subdata.popup, subdata.color), { className: "customPopup" });
        break;

      case "Markers":
        layer = L.marker(JSON.parse(subdata.coords), { icon: subdata.icon })
          .addTo(target) // [-z, x]
          .bindTooltip("", { className: "bg-base-100" })
          .bindPopup(subdata.popup, { className: "customPopup" });
        break;

      case "Text":
        layer = CartographieTextMarker(JSON.parse(subdata.coords), subdata.text, subdata.color, {}, subdata.textStyle)
          .addTo(target) // [-z, x]
          .bindPopup(subdata.popup, { className: "customPopup" });
        break;
    }
    if (layer && subdata.recherche && typeof rechercheInscrire === "function") rechercheInscrire(subdata.recherche, layer, target);
  }

  for (let one in json.markers) {
    subdata = json.markers[one];
    switch (subdata.type) {
      case "Markers":
        layer = L.marker(JSON.parse(subdata.coords), { icon: subdata.icon })
          .addTo(target) // [-z, x]
          .bindTooltip(subdata.tooltip, { className: "bg-base-100" })
          .bindPopup(subdata.popup, { className: "customPopup" });
        if (subdata.recherche && typeof rechercheInscrire === "function") rechercheInscrire(subdata.recherche, layer, target);
        break;
    }
  }
}

window.createMap = function () {
  (async function () {
    const pathname = parsePathName();
    const response = await fetch(
      "assets/data/" + pathname.data + "/info.json",
      { cache: "no-store" }
    );
    const res = await response.json();
    const { mipmaps, spawn } = res;
    const features = res.features || {};

    const updateParams = function () {
      const args = parseHash();

      params.zoom = parseInt(args["zoom"]);
      params.x = parseFloat(args["x"]);
      params.z = parseFloat(args["z"]);
      params.light = parseInt(args["light"]);
      params.signs = parseInt(args["signs"] ?? "1");
      params.marker = (args["marker"] ?? "").split(",").map((i) => +i);
      // Vue unifiée : thèmes masqués (civilisations, commerces, guerres) ; sans &masques, ceux masqués par défaut
      // (les guerres, layers/unifier.js) ; « &masques= » vide : tous les thèmes affichés
      params.masques = "masques" in args
        ? decodeURIComponent(args["masques"]).split(",").filter(Boolean)
        : [...MASQUES_PAR_DEFAUT];

      if (isNaN(params.zoom)) params.zoom = 0;
      if (isNaN(params.x)) params.x = spawn.x;
      if (isNaN(params.z)) params.z = spawn.z;
      if (!features.signs || isNaN(params.marker[0]) || isNaN(params.marker[1]))
        params.marker = null;
    };

    updateParams();

    const map = L.map("map", {
      center: [-params.z, params.x],
      zoom: params.zoom,
      minZoom: -(mipmaps.length - 1),
      maxZoom: 5,
      // Zoom remplacé par celui des outils (ui/outils.js), placé sous la règle
      zoomControl: false,
      crs: L.CRS.Simple,
      maxBounds: [
        [-512 * (mipmaps[0].bounds.maxZ + 1), 512 * mipmaps[0].bounds.minX],
        [-512 * mipmaps[0].bounds.minZ, 512 * (mipmaps[0].bounds.maxX + 1)],
      ],
    });

    const overlayMaps = {};

    const mapLayer = new MinedMapLayer(mipmaps, "map");
    mapLayer.addTo(map);

    const lightLayer = new MinedMapLayer(mipmaps, "light");
    overlayMaps["Illumination"] = lightLayer;
    if (params.light) map.addLayer(lightLayer);

    let signLayer;
    if (features.signs) {
      signLayer = L.layerGroup();
      loadSigns(signLayer);
      if (params.signs) map.addLayer(signLayer);

      overlayMaps["Signs"] = signLayer;
    }

    const layersControl = L.control.layers({}, overlayMaps).addTo(map);

    const coordControl = new CoordControl({ nether: String(pathname.data).startsWith("nether") });
    coordControl.addTo(map);

    // Spawn
    if (pathname.data != "endrya") {
      L.marker([-spawn.z, spawn.x], { icon: SpawnIcon })
        .addTo(map) // [-z, x]
        .bindTooltip('<b class="">Spawn</b>', { className: "bg-base-100" });
    } else {
      L.marker([0, 0], { icon: SpawnIcon })
        .addTo(map) // [-z, x]
        .bindTooltip('<b class="">Spawn</b>', { className: "bg-base-100" });
    }

    let json, calques;
    switch (pathname.option) {
      case "civilisations":
        json = await MarkersCivilisations(pathname.data);
        break;

      case "commerces":
        json = await MarkersCommerces(pathname.data);
        break;

      case "alliances":
        json = await MarkersAlliances(pathname.data);
        break;

      case "religions":
        json = await MarkersReligions(pathname.data);
        break;

      case "guerres":
        json = await MarkersGuerres(pathname.data);
        break;

      case "unifier":
        calques = await MarkersUnifier(pathname.data);
        break;
    }

    // Vue unifiée : un calque par thème dans le sélecteur, et la légende des thèmes affichés (layers/unifier.js, ui/legende.js)
    const themesUnifies = new Map(); // groupe Leaflet -> clé du thème
    let legende = null;
    const masquesActuels = () => [...themesUnifies].filter(([groupe]) => !map.hasLayer(groupe)).map(([, cle]) => cle);
    if (calques) {
      for (const calque of calques) {
        const groupe = L.layerGroup();
        drawJson(calque.json, groupe);
        themesUnifies.set(groupe, calque.cle);
        layersControl.addOverlay(groupe, legendeThemeLabel(calque));
        if (!params.masques.includes(calque.cle)) groupe.addTo(map);
      }
      legende = new LegendeControl(calques.map((calque) => ({ ...calque, entrees: legendeEntrees(calque.cle) }))).addTo(map);
      legende.update(masquesActuels());
    } else {
      // Vue d'un seul thème : sa légende (ui/legende.js)
      legende = legendeVue(pathname.option)?.addTo(map) ?? null;
    }

    highlightLayerControl();

    if (json) drawJson(json, map);

    // Outils (ui/outils.js) : tout en haut à gauche, sur une même ligne, la règle de mesure (le zoom dessous) puis la
    // recherche « Aller à… » ; la liste des résultats s'ouvre sous la recherche sans déplacer la règle ni le zoom
    const recherche = new RechercheControl().addTo(map);
    const regle = new MesureControl({ nether: String(pathname.data).startsWith("nether") }).addTo(map);
    const zoom = new ZoomOutilsControl().addTo(map);
    const coin = recherche.getContainer().parentNode;
    const ligneOutils = L.DomUtil.create("div", "carte-outils-ligne");
    const colonneOutils = L.DomUtil.create("div", "carte-outils-colonne", ligneOutils);
    colonneOutils.append(regle.getContainer(), zoom.getContainer());
    ligneOutils.append(recherche.getContainer());
    coin.insertBefore(ligneOutils, coin.firstChild);

    // Vue mobile : un seul panneau ouvert à la fois en haut de l'écran (recherche, légende, sélecteur de calques)
    panneauxExclusifs({ recherche, legende, layersControl });

    const makeHash = function () {
      let ret = "#x=" + params.x + "&z=" + params.z;

      if (params.zoom != 0) ret += "&zoom=" + params.zoom;

      if (map.hasLayer(lightLayer)) ret += "&light=1";
      if (features.signs && !map.hasLayer(signLayer)) ret += "&signs=0";
      if (params.marker) {
        ret += `&marker=${params.marker[0]},${params.marker[1]}`;
      }
      // Les thèmes masqués, seulement s'ils diffèrent de ceux masqués par défaut (même vide : tout est affiché)
      if (themesUnifies.size) {
        const masques = masquesActuels();
        const parDefaut = masques.length === MASQUES_PAR_DEFAUT.length && masques.every((cle) => MASQUES_PAR_DEFAUT.includes(cle));
        if (!parDefaut) ret += "&masques=" + masques.join(",");
      }

      return ret;
    };

    updateHash = function () {
      window.location.hash = makeHash();
      updateOptions();
    };

    const refreshHash = function (ev) {
      if (ev.type === "layeradd" || ev.type === "layerremove") {
        if (ev.layer !== lightLayer && ev.layer !== signLayer && !themesUnifies.has(ev.layer)) return;
        if (legende && themesUnifies.has(ev.layer)) legende.update(masquesActuels());
      }

      const center = map.getCenter();

      params.zoom = map.getZoom();
      params.x = Math.round(center.lng);
      params.z = Math.round(-center.lat);

      updateHash();
    };

    updateHash();

    map.on("moveend", refreshHash);
    map.on("zoomend", refreshHash);
    map.on("layeradd", refreshHash);
    map.on("layerremove", refreshHash);

    window.onhashchange = function () {
      if (window.location.hash === makeHash()) return;

      const prevMarkerCoords = params.marker;

      updateParams();

      if (params.light) map.addLayer(lightLayer);
      else map.removeLayer(lightLayer);

      for (const [groupe, cle] of themesUnifies) {
        if (params.masques.includes(cle)) map.removeLayer(groupe);
        else map.addLayer(groupe);
      }

      if (features.signs) {
        if (params.signs) map.addLayer(signLayer);
        else map.removeLayer(signLayer);

        if (coordKey(prevMarkerCoords) !== coordKey(params.marker))
          getMarker(params.marker)?.openPopup();
      }

      map.setView([-params.z, params.x], params.zoom);

      updateHash();
    };
  })();
};
