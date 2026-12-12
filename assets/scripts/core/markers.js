var udbIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#17131f",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var redIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#b3263a",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var blueIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#2e4fb0",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var cyanIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#169c9c",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var upIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#8932b8",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var yellowIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#e3a82b",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var greenIcon = L.IconMaterial.icon({
  icon: "",
  iconColor: "#fff",
  markerColor: "#1f7a55",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});

var SpawnIcon = L.IconMaterial.icon({
  icon: "home",
  iconColor: "#fff",
  markerColor: "#17131f",
  outlineColor: "white",
  outlineWidth: 0.5,
  iconSize: [31, 42],
});
var CapitaleIcon = L.AwesomeMarkers.icon({
  prefix: "fa",
  icon: "archway",
  iconColor: "#fff",
  markerColor: "red",
});
var CityIcon = L.AwesomeMarkers.icon({
  prefix: "fa",
  icon: "city",
  iconColor: "#fff",
  markerColor: "blue",
});
var QuartierIcon = L.AwesomeMarkers.icon({
  prefix: "fa",
  icon: "house-flag",
  iconColor: "#fff",
  markerColor: "green",
});
// Marqueurs de cartographie des civilisations (couleur choisie dans l'éditeur)
var CartographieMarkerDefaultColor = "#8932b8";
function CartographieMarkerIcon(color) {
  return L.IconMaterial.icon({
    icon: "flag",
    iconColor: "#fff",
    markerColor: color || CartographieMarkerDefaultColor,
    outlineColor: "white",
    outlineWidth: 0.5,
    iconSize: [31, 42],
  });
}
// Couleur d'une civilisation (champ color, choisi sur le site) : couleur par défaut de ses marqueurs, des frontières
// de ses villes et de ses quartiers ; null sans couleur valide (alors les couleurs par défaut ci-dessous)
function CivilisationColor(civilisation) {
  const color = typeof civilisation?.color === "string" ? civilisation.color.trim() : "";
  return color && CSS.supports("color", color) ? color : null;
}
// Frontières d'une ville ou d'un quartier sans couleur propre, quand leur civilisation n'en a pas non plus
var VilleDefaultColor = "#2e4fb0";
var QuartierDefaultColor = "#e3a82b";
// Bâtiment destructible (cartographie "destructible", vue Guerres) : une flamme plutôt que le drapeau
var DestructibleDefaultColor = "#c98a12";
function DestructibleMarkerIcon(color) {
  return L.IconMaterial.icon({
    icon: "local_fire_department",
    iconColor: "#fff",
    markerColor: color || DestructibleDefaultColor,
    outlineColor: "white",
    outlineWidth: 0.5,
    iconSize: [31, 42],
  });
}
// Zone commerciale (vue Commerces) : marqueur à son centre, pour la repérer même dézoomé
function ZoneCommercialeMarkerIcon(color) {
  return L.IconMaterial.icon({
    icon: "storefront",
    iconColor: "#fff",
    markerColor: color || "#e3a82b",
    outlineColor: "white",
    outlineWidth: 0.5,
    iconSize: [31, 42],
  });
}
// Foire annoncée par une ville (vue Commerces) : Shard-API /marches/list
var FoireColor = "#b02e26";
function FoireMarkerIcon() {
  return L.IconMaterial.icon({
    icon: "festival",
    iconColor: "#fff",
    markerColor: FoireColor,
    outlineColor: "white",
    outlineWidth: 0.5,
    iconSize: [31, 42],
  });
}
// Textes de cartographie en lecture seule (même rendu que la zone de texte
// de leaflet-geoman utilisée dans l'éditeur, voir CartographieTextCss)
var CartographieTextDefaultColor = "#f2f2f2";
// Taille par défaut (textes enregistrés sans taille) et bornes, comme Shard-API (crud.TEXTE_CARTE_TAILLE_*)
var CartographieTextDefaultSize = 13;
var CartographieTextSizeMin = 8;
var CartographieTextSizeMax = 64;
// Tailles proposées dans l'éditeur
var CartographieTextSizes = [
  ["Petit", 11],
  ["Normal", 13],
  ["Grand", 18],
  ["Très grand", 26],
  ["Titre", 40],
];
function CartographieTextColor(color) {
  return /^#[0-9a-f]{3,8}$/i.test(color || "") ? color : CartographieTextDefaultColor;
}
function CartographieTextSize(size) {
  const value = parseInt(size, 10);
  return Number.isFinite(value) ? Math.min(CartographieTextSizeMax, Math.max(CartographieTextSizeMin, value)) : CartographieTextDefaultSize;
}
// Texte clair : liseré sombre autour des lettres ; texte foncé : liseré clair (même seuil YIQ que le site)
function CartographieTextHalo(color) {
  const hex = CartographieTextColor(color).slice(1);
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex.slice(0, 6);
  const n = parseInt(full, 16);
  const yiq = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return yiq >= 128 ? "rgba(0, 0, 0, 0.85)" : "rgba(255, 255, 255, 0.9)";
}
// ===== Échelle des textes =====
// Chaque texte a son niveau de zoom (text_zoom, vide : CartographieTextReferenceZoom, le 1:1 où un bloc fait un pixel) :
// à ce zoom et plus près, il a sa taille ; en dézoomant, il rétrécit de moitié à chaque cran, et disparaît sous
// CartographieTextMinVisible pixels. L'échelle de chaque texte est sa variable CSS --carto-texte-echelle, recalculée à
// chaque zoom (CartographieTextScaling) ; ses tailles en calc(… * échelle) la suivent.
var CartographieTextReferenceZoom = 0;
var CartographieTextMinVisible = 6;
var CartographieTextZoomMin = -10;
var CartographieTextZoomMax = 10;
function CartographieTextZoom(zoom) {
  const value = parseInt(zoom, 10);
  return Number.isFinite(value) ? Math.min(CartographieTextZoomMax, Math.max(CartographieTextZoomMin, value)) : CartographieTextReferenceZoom;
}
// fige : collé à la carte, il grossit aussi en zoomant (comme peint sur le terrain) ; sinon il garde sa taille plus près
function CartographieTextEchelle(zoom, reference, fige = false) {
  const echelle = Math.pow(2, zoom - CartographieTextZoom(reference));
  return fige ? echelle : Math.min(1, echelle);
}
// Libellé d'un niveau de zoom : 0 → « 1:1 », -2 → « 1:4 », 2 → « 4:1 »
function CartographieZoomLabel(zoom) {
  return zoom >= 0 ? `${Math.pow(2, zoom)}:1` : `1:${Math.pow(2, -zoom)}`;
}
// Échelle de tous les textes d'une carte ([data-carto-texte-zoom]) pour un zoom donné ; un texte publié
// ([data-carto-texte-taille]) trop petit est masqué, une zone de texte de l'éditeur jamais. Un texte figé
// ([data-carto-texte-fige="1"]) est collé à la carte : il garde sa taille par rapport au terrain, en zoomant comme en
// dézoomant.
function CartographieTextApplyScale(map, zoom = map.getZoom()) {
  for (const element of map.getContainer().querySelectorAll("[data-carto-texte-zoom]")) {
    const echelle = CartographieTextEchelle(zoom, element.dataset.cartoTexteZoom, element.dataset.cartoTexteFige === "1");
    element.style.setProperty("--carto-texte-echelle", String(echelle));
    if (element.dataset.cartoTexteTaille) {
      element.style.visibility = Number(element.dataset.cartoTexteTaille) * echelle < CartographieTextMinVisible ? "hidden" : "";
    }
  }
}
// À appeler une fois par carte (CartographieTextMarker s'en charge) ; sans effet ensuite
function CartographieTextScaling(map) {
  if (!map || map._cartoTexteEchelle) return;
  map._cartoTexteEchelle = true;
  // zoomanim : l'échelle change avec l'animation du zoom, pas après
  map.on("zoomanim", (e) => CartographieTextApplyScale(map, e.zoom));
  map.on("zoomend layeradd", () => CartographieTextApplyScale(map));
  CartographieTextApplyScale(map);
}

// Style d'un texte : style = { size, background, zoom, fixed } (text_size, text_background, text_zoom, text_fixed).
// background vide (anciens textes) : avec fond sombre, le rendu d'origine ; sans fond : liseré pour rester lisible.
// Tailles en calc(… * échelle) : le texte suit le zoom (CartographieTextScaling).
function CartographieTextCss(color, style = {}) {
  const size = CartographieTextSize(style.size);
  const avecFond = style.background !== false;
  const halo = CartographieTextHalo(color);
  const px = (valeur) => `calc(${valeur}px * var(--carto-texte-echelle, 1))`;
  return {
    color: CartographieTextColor(color),
    fontSize: px(size),
    lineHeight: px(Math.round(size * 1.3)),
    backgroundColor: avecFond ? "rgba(0, 0, 0, 0.7)" : "transparent",
    textShadow: avecFond ? "none" : `0 0 2px ${halo}, 0 0 3px ${halo}, 0 0 1px ${halo}`,
    fontWeight: avecFond ? "normal" : "600",
    borderRadius: px(3),
    padding: avecFond ? `${px(Math.round(size * 0.3))} ${px(Math.round(size * 0.55))} 0 ${px(Math.round(size * 0.55))}` : "0",
  };
}
// Style d'un élément depuis Shard-API (une forme de cartographie)
function CartographieTextStyleOf(carto) {
  return { size: carto?.text_size, background: carto?.text_background, zoom: carto?.text_zoom, fixed: carto?.text_fixed };
}
function CartographieTextMarker(coords, text, color, options = {}, style = {}) {
  const css = CartographieTextCss(color, style);
  const declarations = Object.entries(css)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}:${value}`)
    .join(";");
  const marker = L.marker(coords, {
    ...options,
    icon: L.divIcon({
      className: "",
      iconSize: null,
      iconAnchor: [0, 0],
      html: `<div data-carto-texte-taille="${CartographieTextSize(style.size)}" data-carto-texte-zoom="${CartographieTextZoom(style.zoom)}" data-carto-texte-fige="${style.fixed ? 1 : 0}" style="display:inline-block;white-space:pre;${declarations};">${escapeHtml(text)}</div>`,
    }),
  });
  // Ajouté à une carte : la carte suit l'échelle des textes (une seule fois par carte)
  marker.on("add", () => CartographieTextScaling(marker._map));
  return marker;
}
// Couleurs des religions : champ `color` de la religion s'il s'agit d'une
// couleur CSS valide (ce qui exclut toute injection dans le HTML/SVG), sinon
// couleur de la palette dérivée de l'identifiant. Même règle que ShardUI-2
// (src/utils/religionColor.js), une religion garde sa couleur.
// Palette : teintures de bannière du jeu (charte Tetrago).
var ReligionColors = [
  "#3c44aa", // bleu
  "#b02e26", // rouge
  "#5e7c16", // vert
  "#f9801d", // orange
  "#8932b8", // violet
  "#169c9c", // cyan
  "#c74ebd", // magenta
  "#80c71f", // vert clair
  "#835432", // marron
  "#3ab3da", // bleu clair
];
function ReligionColor(religion) {
  const color = typeof religion?.color === "string" ? religion.color.trim() : "";
  if (color && CSS.supports("color", color)) return color;
  return ReligionColors[Math.abs(parseInt(religion?.id) || 0) % ReligionColors.length];
}
function ReligionIcon(color) {
  return L.IconMaterial.icon({
    icon: "church",
    iconColor: "#fff",
    markerColor: color,
    outlineColor: "white",
    outlineWidth: 0.5,
    iconSize: [31, 42],
  });
}
var ShopIcon = L.AwesomeMarkers.icon({
  prefix: "fa",
  icon: "shop",
  iconColor: "#fff",
  markerColor: "purple",
});
