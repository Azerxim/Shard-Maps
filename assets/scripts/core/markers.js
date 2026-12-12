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
// Style d'un texte : style = { size, background } (champs text_size, text_background de Shard-API).
// background vide (anciens textes) : avec fond sombre, le rendu d'origine ; sans fond : liseré pour rester lisible.
function CartographieTextCss(color, style = {}) {
  const size = CartographieTextSize(style.size);
  const avecFond = style.background !== false;
  const halo = CartographieTextHalo(color);
  return {
    color: CartographieTextColor(color),
    fontSize: `${size}px`,
    lineHeight: `${Math.round(size * 1.3)}px`,
    backgroundColor: avecFond ? "rgba(0, 0, 0, 0.7)" : "transparent",
    textShadow: avecFond ? "none" : `0 0 2px ${halo}, 0 0 3px ${halo}, 0 0 1px ${halo}`,
    fontWeight: avecFond ? "normal" : "600",
    padding: avecFond ? `${Math.round(size * 0.3)}px ${Math.round(size * 0.55)}px 0 ${Math.round(size * 0.55)}px` : "0",
  };
}
// Style d'un élément depuis Shard-API (une forme de cartographie)
function CartographieTextStyleOf(carto) {
  return { size: carto?.text_size, background: carto?.text_background };
}
function CartographieTextMarker(coords, text, color, options = {}, style = {}) {
  const css = CartographieTextCss(color, style);
  const declarations = Object.entries(css)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}:${value}`)
    .join(";");
  return L.marker(coords, {
    ...options,
    icon: L.divIcon({
      className: "",
      iconSize: null,
      iconAnchor: [0, 0],
      html: `<div style="display:inline-block;white-space:pre;border-radius:3px;${declarations};">${escapeHtml(text)}</div>`,
    }),
  });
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
