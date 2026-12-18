/**
 * Outils de la carte complète (index.html), en haut à gauche sous la date de la carte :
 *  - Zoom : boutons + et − au style de ceux de la navigation, sous la règle, à une place fixe.
 *  - Recherche « Aller à… » : une ville, un quartier, une civilisation, un magasin, une zone commerciale, une foire, ou
 *    des coordonnées (« 120 -340 », « x=120 z=-340 », ou X Y Z tels que F3 les affiche). Le choix centre la carte et
 *    ouvre la popup du lieu. Les lieux viennent des calques dessinés : chaque élément d'un calque (layers/*.js) peut
 *    porter `recherche: [{ titre, type, detail?, priorite? }]`, inscrit par drawJson (pages/map.js). Pour un même lieu
 *    (type, titre, détail), l'élément de plus haute priorité l'emporte : une civilisation mène à sa capitale.
 *  - Règle de mesure : deux clics → distance en blocs et temps de trajet, réel et RP (mêmes règles que l'outil
 *    « Distance et temps de trajet » de la page /outils du site, ShardUI-2 : config/aides.js et utils/aides.js).
 */

// ===== Recherche « Aller à… » =====

const RECHERCHE_MAX_RESULTATS = 8;
// clé (type|titre|détail) -> { titre, type, detail, priorite, layer, groupe, normeTitre, norme }
const rechercheLieux = new Map();

// Minuscules sans accents, pour comparer « Ébène » et « ebene »
function normaliserRecherche(texte) {
  return String(texte ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// Inscrit les lieux d'un élément dessiné. groupe : calque du thème dans la vue unifiée (réaffiché s'il est masqué)
function rechercheInscrire(entrees, layer, groupe) {
  for (const entree of entrees || []) {
    if (!entree?.titre) continue;
    const cle = [entree.type, entree.titre, entree.detail ?? ""].join("|");
    const existante = rechercheLieux.get(cle);
    if (existante && (existante.priorite ?? 0) >= (entree.priorite ?? 0)) continue;
    rechercheLieux.set(cle, {
      ...entree,
      layer,
      groupe,
      normeTitre: normaliserRecherche(entree.titre),
      norme: normaliserRecherche(`${entree.titre} ${entree.detail ?? ""}`),
    });
  }
}

// Coordonnées saisies → { x, z }, ou null si le texte n'en est pas
function rechercheCoordonnees(texte) {
  const brut = String(texte ?? "").trim();
  if (!/^[\sxyz=:,;/.\d-]+$/i.test(brut) || !/\d/.test(brut)) return null;
  const nommees = {};
  for (const [, axe, valeur] of brut.matchAll(/([xyz])\s*[=:]?\s*(-?\d+(?:\.\d+)?)/gi)) {
    nommees[axe.toLowerCase()] = Number(valeur);
  }
  if (nommees.x != null && nommees.z != null) return { x: nommees.x, z: nommees.z };
  const nombres = [...brut.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  if (nombres.length === 2) return { x: nombres[0], z: nombres[1] };
  if (nombres.length === 3) return { x: nombres[0], z: nombres[2] }; // X Y Z
  return null;
}

// Lieux correspondant au texte : le titre qui commence par le texte d'abord, puis un mot du titre, puis le reste
function rechercheResultats(texte) {
  const requete = normaliserRecherche(texte);
  if (!requete) return [];
  const resultats = [];
  for (const lieu of rechercheLieux.values()) {
    let rang;
    if (lieu.normeTitre.startsWith(requete)) rang = 0;
    else if (lieu.normeTitre.split(/[\s'’-]+/).some((mot) => mot.startsWith(requete))) rang = 1;
    else if (lieu.normeTitre.includes(requete)) rang = 2;
    else if (lieu.norme.includes(requete)) rang = 3;
    else continue;
    resultats.push({ lieu, rang });
  }
  return resultats
    .sort((a, b) => a.rang - b.rang || a.lieu.titre.localeCompare(b.lieu.titre, "fr"))
    .slice(0, RECHERCHE_MAX_RESULTATS)
    .map(({ lieu }) => lieu);
}

const RechercheControl = L.Control.extend({
  options: { position: "topleft" },

  onAdd: function (map) {
    this._map = map;
    this._choix = [];
    this._actif = -1;
    this._repere = null;

    const container = L.DomUtil.create("div", "leaflet-control carte-recherche bg-base-200 rounded-box shadow");
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    const champ = L.DomUtil.create("label", "input input-sm flex items-center gap-2", container);
    champ.innerHTML = '<i class="fa-solid fa-magnifying-glass opacity-60"></i>';
    const input = L.DomUtil.create("input", "grow", champ);
    input.type = "search";
    input.placeholder = "Aller à… (lieu ou X Z)";
    input.setAttribute("aria-label", "Aller à un lieu ou à des coordonnées");
    input.autocomplete = "off";
    this._input = input;
    // Effacer : remplace la croix du navigateur, visible seulement quand le champ n'est pas vide
    const effacer = L.DomUtil.create("button", "carte-recherche-effacer btn btn-ghost btn-xs btn-circle hidden", champ);
    effacer.type = "button";
    effacer.title = "Effacer";
    effacer.setAttribute("aria-label", "Effacer la recherche");
    effacer.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    effacer.addEventListener("mousedown", (e) => e.preventDefault()); // garde le focus dans le champ
    effacer.addEventListener("click", () => {
      input.value = "";
      this._afficher();
      input.focus();
    });
    this._effacer = effacer;

    const liste = L.DomUtil.create("ul", "menu menu-sm w-full p-1 hidden", container);
    liste.setAttribute("role", "listbox");
    this._liste = liste;

    input.addEventListener("input", () => this._afficher());
    input.addEventListener("focus", () => this._afficher());
    input.addEventListener("keydown", (e) => this._clavier(e));
    // Laisse le temps au clic sur un résultat d'aboutir
    input.addEventListener("blur", () => setTimeout(() => this._fermer(), 150));
    return container;
  },

  _afficher: function () {
    const texte = this._input.value;
    this._effacer.classList.toggle("hidden", !texte);
    const coords = rechercheCoordonnees(texte);
    this._choix = [
      ...(coords ? [{ coords, titre: `X ${coords.x} · Z ${coords.z}`, type: "Coordonnées" }] : []),
      ...rechercheResultats(texte),
    ];
    this._actif = this._choix.length ? 0 : -1;
    this._liste.replaceChildren();
    if (!texte.trim()) return this._fermer();

    if (!this._choix.length) {
      const vide = L.DomUtil.create("li", "menu-disabled", this._liste);
      vide.innerHTML = "<span>Aucun lieu trouvé</span>";
    }
    this._choix.forEach((choix, i) => {
      const li = L.DomUtil.create("li", "", this._liste);
      const a = L.DomUtil.create("a", "flex flex-col items-start gap-0", li);
      a.setAttribute("role", "option");
      const titre = L.DomUtil.create("span", "font-semibold", a);
      titre.textContent = choix.titre;
      const detail = L.DomUtil.create("span", "text-xs opacity-70", a);
      detail.textContent = [choix.type, choix.detail].filter(Boolean).join(" · ");
      a.addEventListener("mousedown", (e) => e.preventDefault()); // garde le focus jusqu'au clic
      a.addEventListener("click", () => this._aller(i));
    });
    this._surligner();
    this._liste.classList.remove("hidden");
  },

  _surligner: function () {
    [...this._liste.querySelectorAll("a")].forEach((a, i) => a.classList.toggle("bg-base-300", i === this._actif));
  },

  _fermer: function () {
    this._liste.classList.add("hidden");
  },

  _clavier: function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!this._choix.length) return;
      e.preventDefault();
      const pas = e.key === "ArrowDown" ? 1 : -1;
      this._actif = (this._actif + pas + this._choix.length) % this._choix.length;
      this._surligner();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (this._actif >= 0) this._aller(this._actif);
    } else if (e.key === "Escape") {
      this._input.value = "";
      this._fermer();
      this._input.blur();
    }
  },

  _aller: function (i) {
    const choix = this._choix[i];
    if (!choix) return;
    const map = this._map;
    this._repere?.remove();
    this._repere = null;
    this._fermer();
    this._input.value = choix.titre;
    this._input.blur();

    // Au moins l'échelle 1:1 (un pixel par bloc), pour voir le lieu de près
    const zoom = Math.max(map.getZoom(), 0);

    if (choix.coords) {
      const latlng = L.latLng(-choix.coords.z, choix.coords.x); // [-z, x]
      map.setView(latlng, zoom);
      this._repere = L.circleMarker(latlng, { radius: 8, color: "#e3a82b", weight: 3, fillOpacity: 0.4 })
        .addTo(map)
        .bindPopup(`<b>X: ${escapeHtml(choix.coords.x)} &nbsp; Z: ${escapeHtml(choix.coords.z)}</b>`, { className: "customPopup" })
        .openPopup();
      return;
    }

    // Vue unifiée : le thème du lieu est réaffiché s'il était masqué
    if (choix.groupe && choix.groupe !== map && !map.hasLayer(choix.groupe)) map.addLayer(choix.groupe);
    const latlng = choix.layer.getLatLng ? choix.layer.getLatLng() : choix.layer.getBounds().getCenter();
    map.setView(latlng, zoom, { animate: false });
    choix.layer.openPopup(latlng);
  },
});

// ===== Règle de mesure =====

// Mêmes valeurs que ShardUI-2/src/config/aides.js (VITESSES, ECHELLE_RP, DUREE_JOUR_MINECRAFT, RAPPORT_NETHER)
const MESURE_VITESSES = [
  { label: "À pied", icon: "fa-solid fa-person-walking", vitesse: 4.3 },
  { label: "À cheval", icon: "fa-solid fa-horse", vitesse: 9.5 },
];
const MESURE_ECHELLE_RP = 10; // dans le récit, 1 bloc = 10 mètres
const MESURE_DUREE_JOUR_MINECRAFT = 1200; // secondes réelles : un jour de Minecraft vaut un jour RP
const MESURE_RAPPORT_NETHER = 8;
const MESURE_COULEUR = "#e3a82b"; // or, charte Tetrago

// Durée réelle (secondes) → « 45 s », « 3 min 20 s », « 1 h 05 » (comme DistanceVilles.jsx)
function mesureDuree(secondes) {
  const total = Math.round(secondes);
  if (total < 60) return `${total} s`;
  const heures = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (heures) return `${heures} h ${String(minutes).padStart(2, "0")}`;
  const reste = total % 60;
  return reste ? `${minutes} min ${String(reste).padStart(2, "0")} s` : `${minutes} min`;
}

// Durée réelle d'un trajet en jeu (secondes) → temps RP (comme dureeRp de ShardUI-2/src/utils/aides.js)
function mesureDureeRp(secondes) {
  const heures = Math.round(((secondes * MESURE_ECHELLE_RP) / MESURE_DUREE_JOUR_MINECRAFT) * 24);
  if (heures < 1) return "moins d'une heure";
  const jours = Math.floor(heures / 24);
  const reste = heures % 24;
  const texteJours = jours ? `${jours} jour${jours > 1 ? "s" : ""}` : "";
  return [texteJours, reste ? `${reste} h` : ""].filter(Boolean).join(" ");
}

// Point de la carte → bloc { x, z }
function mesureBloc(latlng) {
  return { x: Math.round(latlng.lng), z: Math.round(-latlng.lat) };
}

// Contenu de l'étiquette : distance et temps de trajet entre deux blocs
function mesureTexte(a, b, nether) {
  const blocs = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
  const lignes = [
    `<b>${blocs.toLocaleString("fr-FR")} bloc${blocs > 1 ? "s" : ""}</b>`,
    ...(nether
      ? [`<span class="opacity-70">≈ ${(blocs * MESURE_RAPPORT_NETHER).toLocaleString("fr-FR")} blocs à la surface</span>`]
      : []),
    ...MESURE_VITESSES.map(
      (moyen) =>
        `<span><i class="${moyen.icon}"></i> ${moyen.label} : ${mesureDuree(blocs / moyen.vitesse)} · RP ${mesureDureeRp(blocs / moyen.vitesse)}</span>`,
    ),
    `<span class="text-xs opacity-60">X ${a.x} Z ${a.z} → X ${b.x} Z ${b.z}</span>`,
  ];
  return `<div class="flex flex-col gap-0.5">${lignes.join("")}</div>`;
}

const MesureControl = L.Control.extend({
  options: { position: "topleft", nether: false },

  onAdd: function (map) {
    this._map = map;
    this._actif = false;
    this._groupe = L.layerGroup();

    // Même bouton que ceux de la navigation de la carte (sélecteur de carte, options, thème)
    const container = L.DomUtil.create("div", "leaflet-control");
    const bouton = L.DomUtil.create("a", "carte-outil btn bg-base-200 rounded-box rounded-3xl", container);
    bouton.href = "#";
    bouton.title = "Règle : mesurer une distance (deux clics, Échap pour quitter)";
    bouton.setAttribute("role", "button");
    bouton.setAttribute("aria-pressed", "false");
    bouton.innerHTML = '<i class="fa-solid fa-ruler"></i>';
    this._bouton = bouton;
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.on(bouton, "click", (e) => {
      L.DomEvent.preventDefault(e);
      this._basculer();
    });

    this._onClick = (e) => this._clic(e.latlng);
    this._onMove = (e) => this._apercu(e.latlng);
    this._onKey = (e) => {
      if (e.key === "Escape") this._basculer(false);
    };
    return container;
  },

  onRemove: function () {
    this._basculer(false);
  },

  _basculer: function (actif = !this._actif) {
    if (actif === this._actif) return;
    const map = this._map;
    this._actif = actif;
    this._bouton.classList.toggle("carte-outil-actif", actif);
    this._bouton.setAttribute("aria-pressed", String(actif));
    map.getContainer().classList.toggle("mesure-active", actif);
    if (actif) {
      map.closePopup();
      map.doubleClickZoom.disable();
      this._groupe.addTo(map);
      map.on("click", this._onClick);
      map.on("mousemove", this._onMove);
      document.addEventListener("keydown", this._onKey);
    } else {
      map.doubleClickZoom.enable();
      map.off("click", this._onClick);
      map.off("mousemove", this._onMove);
      document.removeEventListener("keydown", this._onKey);
      this._effacer();
      this._groupe.remove();
    }
  },

  _effacer: function () {
    this._groupe.clearLayers();
    this._depart = null;
    this._ligne = null;
    this._fini = false;
  },

  _clic: function (latlng) {
    // Premier point, ou nouvelle mesure après une mesure terminée
    if (!this._depart || this._fini) {
      this._effacer();
      this._depart = latlng;
      L.circleMarker(latlng, { radius: 5, color: MESURE_COULEUR, fillOpacity: 1, interactive: false }).addTo(this._groupe);
      this._ligne = L.polyline([latlng, latlng], { color: MESURE_COULEUR, weight: 3, dashArray: "6 6", interactive: false })
        .addTo(this._groupe)
        .bindTooltip("", { permanent: true, direction: "top", className: "bg-base-100", interactive: false });
      return;
    }
    // Second point : la mesure est figée jusqu'au clic suivant
    this._apercu(latlng);
    this._ligne.setStyle({ dashArray: null });
    L.circleMarker(latlng, { radius: 5, color: MESURE_COULEUR, fillOpacity: 1, interactive: false }).addTo(this._groupe);
    this._fini = true;
  },

  _apercu: function (latlng) {
    if (!this._depart || this._fini) return;
    this._ligne.setLatLngs([this._depart, latlng]);
    this._ligne.setTooltipContent(mesureTexte(mesureBloc(this._depart), mesureBloc(latlng), this.options.nether));
    this._ligne.openTooltip(latlng);
  },
});

// ===== Zoom =====

// Remplace le zoom de Leaflet : deux boutons au style de la règle (btn bg-base-200), l'un sous l'autre, grisés
// quand le zoom est au plus près ou au plus loin
const ZoomOutilsControl = L.Control.extend({
  options: { position: "topleft" },

  onAdd: function (map) {
    this._map = map;
    const container = L.DomUtil.create("div", "leaflet-control carte-zoom");
    const bouton = (icone, titre, action) => {
      const a = L.DomUtil.create("a", "carte-outil btn bg-base-200 rounded-box rounded-3xl", container);
      a.href = "#";
      a.title = titre;
      a.setAttribute("role", "button");
      a.setAttribute("aria-label", titre);
      a.innerHTML = `<i class="fa-solid ${icone}"></i>`;
      L.DomEvent.on(a, "click", (e) => {
        L.DomEvent.preventDefault(e);
        if (!a.classList.contains("btn-disabled")) action(e.shiftKey ? 3 : 1);
      });
      return a;
    };
    this._plus = bouton("fa-plus", "Zoomer", (pas) => map.zoomIn(pas));
    this._moins = bouton("fa-minus", "Dézoomer", (pas) => map.zoomOut(pas));
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);
    map.on("zoomend zoomlevelschange", this._maj, this);
    this._maj();
    return container;
  },

  onRemove: function (map) {
    map.off("zoomend zoomlevelschange", this._maj, this);
  },

  _maj: function () {
    const map = this._map;
    const bloquer = (a, bloque) => {
      a.classList.toggle("btn-disabled", bloque);
      a.setAttribute("aria-disabled", String(bloque));
    };
    bloquer(this._plus, map.getZoom() >= map.getMaxZoom());
    bloquer(this._moins, map.getZoom() <= map.getMinZoom());
  },
});
