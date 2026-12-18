/**
 * Éditeur de cartographie branché sur Shard-API (routes /cartographie/*).
 *
 * L'entité éditée est passée dans la query string :
 *  - {dimension}-editor-civilisations?civilisation=ID : marqueurs de la civilisation
 *  - {dimension}-editor-civilisations?ville=ID        : frontières de la ville
 *  - {dimension}-editor-civilisations?quartier=ID     : frontières du quartier
 *  - {dimension}-editor-civilisations?guerre=ID       : zones de conflit d'une guerre en cours
 *  - {dimension}-editor-civilisations?destructible=ID : bâtiments (marqueurs) et zones destructibles d'une ville
 *  - {dimension}-editor-civilisations?commerciale=ID  : marchés et quartiers marchands d'une ville
 *
 * Les autres civilisations / villes sont affichées en lecture seule pour le
 * contexte. Marqueurs de la civilisation, frontières de ses villes et de ses
 * quartiers : sans couleur choisie, ils sont enregistrés sans couleur et prennent
 * celle de la civilisation (CivilisationColor), même si elle change ensuite. Les modifications restent locales jusqu'au clic sur "Save".
 * Coordonnées stockées au format Leaflet ([-z, x]), comme les données existantes.
 */

const CARTOGRAPHIE_EDITOR_MODES = {
  civilisation: {
    label: "Marqueurs",
    shapes: ["Marker", "Text"],
    defaultColor: CartographieMarkerDefaultColor,
  },
  ville: {
    label: "Frontières",
    shapes: ["Polygon", "Rectangle"],
    defaultColor: VilleDefaultColor,
  },
  quartier: {
    label: "Frontières du quartier",
    shapes: ["Polygon", "Rectangle"],
    defaultColor: QuartierDefaultColor,
  },
  guerre: {
    label: "Zones de conflit",
    shapes: ["Polygon", "Rectangle", "Marker"],
    defaultColor: "#b3263a",
  },
  // Ce qu'une guerre RP autorise à détruire dans la ville : un marqueur par bâtiment, un polygone par zone.
  // Chaque élément est nommé (pas de titre par défaut) pour être reconnaissable sur la fiche de la ville.
  destructible: {
    label: "Zones et bâtiments destructibles",
    shapes: ["Marker", "Polygon", "Rectangle"],
    defaultColor: "#c98a12",
    titlePlaceholder: "Nom du bâtiment ou de la zone",
    removeLabels: { Marker: "le bâtiment", Polygon: "la zone", Rectangle: "la zone" },
  },
  // Marchés et quartiers marchands de la ville : leurs boutiques sont les magasins situés à l'intérieur
  commerciale: {
    label: "Zones commerciales",
    shapes: ["Polygon", "Rectangle"],
    defaultColor: "#e3a82b",
    titlePlaceholder: "Nom du marché ou du quartier marchand",
    removeLabels: { Polygon: "la zone", Rectangle: "la zone" },
  },
};

let cartographieEditor = null;

// Introduction de l'entité éditée, à la place de la description propre à chaque tracé : celle de la fiche sur le site,
// partagée par tous ses tracés et affichée dans les popups de la carte. Civilisation : son champ `description` (texte
// court de sa fiche, section « Introduction ») ; ville : son champ `introduction` (500 caractères au plus).
const CARTOGRAPHIE_INTRODUCTIONS = {
  civilisation: { champ: "description", label: "Introduction de la civilisation", maxLength: null },
  ville: { champ: "introduction", label: "Introduction de la ville", maxLength: 500 },
};

// { valeur, enregistree } pour une civilisation ou une ville, sinon null
function cartographieIntroduction(type, entity) {
  const config = CARTOGRAPHIE_INTRODUCTIONS[type];
  if (!config) return null;
  const valeur = entity[config.champ] ?? "";
  return { ...config, valeur, enregistree: valeur };
}

function introductionModifiee() {
  const intro = cartographieEditor?.introduction;
  return Boolean(intro) && intro.valeur.trim() !== String(intro.enregistree).trim();
}

// Enregistre l'introduction sur la fiche (les routes de mise à jour attendent la fiche entière : elle est renvoyée telle
// qu'elle a été lue, seule l'introduction change)
async function enregistrerIntroduction() {
  const { type, typeId, entity, introduction } = cartographieEditor;
  const valeur = introduction.valeur.trim();
  if (type === "civilisation") {
    const { title, date_founded, gouvernement_id, color, icon, is_public, is_civilisation_dirigeante, dirigeante_civilisation_id } = entity;
    await shardApiRequest("PUT", `/civilisations/update/${typeId}`, {
      title, description: valeur, date_founded, gouvernement_id, color, icon, is_public, is_civilisation_dirigeante, dirigeante_civilisation_id,
    });
  } else {
    await shardApiRequest("PUT", `/civilisations/villes/update/${typeId}`, { ...entity, introduction: valeur });
  }
  entity[introduction.champ] = valeur;
  introduction.valeur = valeur;
  introduction.enregistree = valeur;
}

// Palette des couleurs proposées dans la popup : émaux de la charte et teintures de bannière (celles des religions),
// comme le sélecteur de couleur du site (ShardUI-2, utils/couleurFiche.js PALETTE_COULEURS)
const CARTOGRAPHIE_PALETTE = [
  ["Gueules", "#b3263a"], ["Azur", "#2e4fb0"], ["Sinople", "#1f7a55"], ["Or", "#e3a82b"], ["Sable", "#17131f"],
  ["Argent", "#e6e4ec"], ["Bois", "#7a5230"],
  ["Bleu", "#3c44aa"], ["Rouge", "#b02e26"], ["Vert", "#5e7c16"], ["Orange", "#f9801d"], ["Violet", "#8932b8"],
  ["Cyan", "#169c9c"], ["Magenta", "#c74ebd"], ["Vert clair", "#80c71f"], ["Marron", "#835432"], ["Bleu clair", "#3ab3da"],
];

function roundCartographieCoord(value) {
  return Math.round(value * 2) / 2;
}

function isPointShape(shape) {
  return shape === "Marker" || shape === "Text";
}

// Types dont les éléments prennent par défaut la couleur de leur civilisation
const CARTOGRAPHIE_TYPES_CIVILISATION = ["civilisation", "ville", "quartier"];

function cartographieDefaultColor(shape) {
  return shape === "Text" ? CartographieTextDefaultColor : cartographieEditor.defaultColor;
}

// Élément sans couleur propre : il suit la couleur de la civilisation (textes exclus, toujours clairs par défaut)
function suitCouleurCivilisation(shape) {
  return CARTOGRAPHIE_TYPES_CIVILISATION.includes(cartographieEditor.type) && shape !== "Text";
}

function applyCartographieColor(layer, entry) {
  if (entry.shape === "Marker") layer.setIcon(CartographieMarkerIcon(entry.color));
  else if (entry.shape === "Text") applyCartographieTextStyle(layer, entry);
  else layer.setStyle({ color: entry.color, fillColor: entry.color });
}

// Texte : couleur, taille et fond appliqués à la zone de texte de geoman (même rendu que CartographieTextMarker),
// puis zone redimensionnée à son contenu
function applyCartographieTextStyle(layer, entry) {
  const element = layer.pm.getElement?.();
  if (!element) return;
  Object.assign(element.style, CartographieTextCss(entry.color, { size: entry.textSize, background: entry.textBackground }));
  // Niveau de zoom du texte : son échelle suit la carte comme sur la carte publiée
  element.dataset.cartoTexteZoom = String(CartographieTextZoom(entry.textZoom));
  element.dataset.cartoTexteFige = entry.textFixed ? "1" : "0";
  if (cartographieEditor?.map) CartographieTextApplyScale(cartographieEditor.map);
  layer.pm._autoResize?.();
}

// Zones de texte de l'éditeur : elles suivent l'échelle de la carte comme les textes publiés (CartographieTextScaling),
// sans jamais disparaître (il faut pouvoir les retrouver), et sont redimensionnées après chaque zoom
function suivreZoomTextesEditeur(map) {
  CartographieTextScaling(map);
  map.on("zoomend", () => {
    if (!cartographieEditor) return;
    for (const [layer, entry] of cartographieEditor.layers) {
      if (entry.shape === "Text" && !entry.deleted) layer.pm._autoResize?.();
    }
  });
}

function cartographieCoordinates(layer, shape) {
  if (isPointShape(shape)) {
    const latlng = layer.getLatLng();
    return JSON.stringify([
      roundCartographieCoord(latlng.lat),
      roundCartographieCoord(latlng.lng),
    ]);
  }
  return JSON.stringify(
    layer
      .getLatLngs()[0]
      .map((latlng) => [
        roundCartographieCoord(latlng.lat),
        roundCartographieCoord(latlng.lng),
      ]),
  );
}

function setEditorInfo(text, className = "") {
  const info = document.getElementById("EditorInfo");
  if (!info) return;
  info.textContent = text;
  info.className = "badge badge-lg h-auto py-2 rounded-3xl " + className;
}

async function loadCartographieEditorEntity(pathname) {
  const search = parseSearch();
  const type = ["civilisation", "ville", "quartier", "guerre", "destructible", "commerciale"].find((key) => search[key]);
  if (!type) return null;

  const typeId = parseInt(search[type]);
  const dimensions = await shardApiGet("/cartographie/dimensions/read?limit=1000");
  const dimension = dimensions.find(
    (d) => (d.link || "").toLowerCase() === String(pathname.data).toLowerCase(),
  );
  if (!dimension) throw new Error(`Dimension "${pathname.data}" inconnue de Shard-API`);

  let entity;
  if (type === "civilisation") {
    entity = (await shardApiGet(`/civilisations/read/${typeId}`)).civilisation;
  } else if (type === "guerre") {
    // Guerre publique uniquement : les zones se tracent une fois la guerre validée
    entity = (await shardApiGet(`/guerres/read/${typeId}`)).guerre;
  } else if (type === "quartier") {
    // Le quartier n'a pas de dimension propre : c'est celle de sa ville
    const infos = await shardApiGet(`/civilisations/quartiers/read/${typeId}`);
    entity = infos.quartier ? { ...infos.quartier, ville: infos.ville } : null;
  } else {
    // Ville : ses frontières, ses bâtiments et zones destructibles, ou ses zones commerciales
    entity = (await shardApiGet(`/civilisations/villes/id/${typeId}`)).ville;
  }
  if (!entity) throw new Error(`${type} ${typeId} introuvable`);

  // Couleur de la civilisation propriétaire : couleur par défaut des marqueurs et frontières
  let civilisationColor = null;
  if (type === "civilisation") {
    civilisationColor = CivilisationColor(entity);
  } else if (type === "ville" || type === "quartier") {
    const civilisationId = type === "ville" ? entity.civilisation_id : entity.ville?.civilisation_id;
    if (civilisationId) {
      civilisationColor = await shardApiGet(`/civilisations/read/${civilisationId}`)
        .then((data) => CivilisationColor(data.civilisation))
        .catch(() => null);
    }
  }

  const cartographies = (
    await shardApiGet(`/cartographie/entity/${type}/${typeId}`)
  ).filter((carto) => carto.dimension_id === dimension.id);

  return { type, typeId, entity, dimension, cartographies, civilisationColor };
}

// Réglages d'un texte : fond sombre ou liseré seul, taille (préréglages ou valeur libre en pixels)
function buildCartographieTextStyleFields(layer, entry) {
  const wrapper = document.createElement("div");
  wrapper.className = "flex flex-col gap-2";
  const appliquer = () => {
    entry.dirty = true;
    applyCartographieTextStyle(layer, entry);
  };

  const fond = document.createElement("label");
  fond.className = "flex flex-row items-center gap-2 cursor-pointer";
  const fondCase = document.createElement("input");
  fondCase.type = "checkbox";
  fondCase.className = "toggle toggle-sm";
  fondCase.checked = entry.textBackground !== false;
  const fondTexte = document.createElement("span");
  const libelleFond = () => {
    fondTexte.textContent = fondCase.checked ? "Avec fond sombre" : "Sans fond (liseré pour rester lisible)";
  };
  libelleFond();
  fondCase.addEventListener("change", () => {
    entry.textBackground = fondCase.checked;
    libelleFond();
    appliquer();
  });
  fond.append(fondCase, fondTexte);

  const taille = document.createElement("div");
  taille.className = "flex flex-col gap-1";
  const tailleLibelle = document.createElement("span");
  tailleLibelle.textContent = "Taille";
  const tailleLigne = document.createElement("div");
  tailleLigne.className = "flex flex-row items-center gap-2";
  const choix = document.createElement("select");
  choix.className = "select select-sm";
  choix.setAttribute("aria-label", "Taille du texte");
  for (const [nom, valeur] of CartographieTextSizes) {
    const option = document.createElement("option");
    option.value = String(valeur);
    option.textContent = `${nom} (${valeur} px)`;
    choix.appendChild(option);
  }
  const personnalisee = document.createElement("option");
  personnalisee.value = "";
  personnalisee.textContent = "Personnalisée";
  choix.appendChild(personnalisee);
  const nombre = document.createElement("input");
  nombre.type = "number";
  nombre.min = String(CartographieTextSizeMin);
  nombre.max = String(CartographieTextSizeMax);
  nombre.step = "1";
  nombre.className = "input input-sm w-20";
  nombre.setAttribute("aria-label", "Taille du texte en pixels");
  const px = document.createElement("span");
  px.textContent = "px";
  const afficherTaille = () => {
    const actuelle = CartographieTextSize(entry.textSize);
    nombre.value = String(actuelle);
    choix.value = CartographieTextSizes.some(([, valeur]) => valeur === actuelle) ? String(actuelle) : "";
  };
  afficherTaille();
  choix.addEventListener("change", () => {
    if (!choix.value) {
      nombre.focus();
      return;
    }
    entry.textSize = Number(choix.value);
    afficherTaille();
    appliquer();
  });
  nombre.addEventListener("input", () => {
    const valeur = parseInt(nombre.value, 10);
    const valide = valeur >= CartographieTextSizeMin && valeur <= CartographieTextSizeMax;
    nombre.classList.toggle("input-error", !valide);
    if (!valide) return;
    entry.textSize = valeur;
    choix.value = CartographieTextSizes.some(([, v]) => v === valeur) ? String(valeur) : "";
    appliquer();
  });
  nombre.addEventListener("blur", afficherTaille);
  tailleLigne.append(choix, nombre, px);
  taille.append(tailleLibelle, tailleLigne);

  // Niveau de zoom : celui où le texte a sa taille ; plus loin il rétrécit (et disparaît s'il devient illisible)
  const zoom = document.createElement("div");
  zoom.className = "flex flex-col gap-1";
  const zoomLibelle = document.createElement("span");
  zoomLibelle.textContent = "Taille réelle au zoom";
  const zoomLigne = document.createElement("div");
  zoomLigne.className = "flex flex-row items-center gap-2";
  const zoomChoix = document.createElement("select");
  zoomChoix.className = "select select-sm";
  zoomChoix.setAttribute("aria-label", "Niveau de zoom du texte");
  const map = cartographieEditor.map;
  const zoomMin = Math.max(CartographieTextZoomMin, Math.ceil(map.getMinZoom()));
  const zoomMax = Math.min(CartographieTextZoomMax, Math.floor(Number.isFinite(map.getMaxZoom()) ? map.getMaxZoom() : 5));
  for (let niveau = zoomMax; niveau >= zoomMin; niveau--) {
    const option = document.createElement("option");
    option.value = String(niveau);
    option.textContent = `${CartographieZoomLabel(niveau)}${niveau === CartographieTextReferenceZoom ? " (1 bloc = 1 px)" : ""}`;
    zoomChoix.appendChild(option);
  }
  zoomChoix.value = String(CartographieTextZoom(entry.textZoom));
  zoomChoix.addEventListener("change", () => {
    entry.textZoom = Number(zoomChoix.value);
    appliquer();
  });
  const zoomActuel = document.createElement("button");
  zoomActuel.type = "button";
  zoomActuel.className = "btn btn-xs btn-ghost rounded-3xl";
  zoomActuel.textContent = "Zoom actuel";
  zoomActuel.title = "Le texte a sa taille au zoom de la carte affichée";
  zoomActuel.addEventListener("click", () => {
    entry.textZoom = Math.min(zoomMax, Math.max(zoomMin, Math.round(map.getZoom())));
    zoomChoix.value = String(entry.textZoom);
    appliquer();
  });
  const zoomAide = document.createElement("span");
  zoomAide.className = "text-xs opacity-70";
  zoomAide.textContent = "Plus près, il garde sa taille ; plus loin, il rétrécit avec la carte.";
  zoomLigne.append(zoomChoix, zoomActuel);
  zoom.append(zoomLibelle, zoomLigne, zoomAide);

  // Figé : le texte est collé à la carte, il garde sa taille par rapport au terrain (il grossit aussi en zoomant)
  const fige = document.createElement("label");
  fige.className = "flex flex-row items-center gap-2 cursor-pointer";
  const figeCase = document.createElement("input");
  figeCase.type = "checkbox";
  figeCase.className = "toggle toggle-sm";
  figeCase.checked = Boolean(entry.textFixed);
  const figeTexte = document.createElement("span");
  const afficherFige = () => {
    figeTexte.textContent = figeCase.checked ? "Figé sur la carte : grossit et rétrécit avec elle" : "Non figé : garde sa taille en zoomant";
    zoomAide.textContent = figeCase.checked
      ? "À ce zoom, il a la taille choisie ; il grossit en zoomant et rétrécit en dézoomant, comme le terrain."
      : "Plus près, il garde sa taille ; plus loin, il rétrécit avec la carte.";
  };
  afficherFige();
  figeCase.addEventListener("change", () => {
    entry.textFixed = figeCase.checked;
    afficherFige();
    appliquer();
  });
  fige.append(figeCase, figeTexte);

  wrapper.append(fond, taille, fige, zoom);
  return wrapper;
}

// Formulaire de propriétés affiché dans la popup d'une couche éditable
function buildCartographieForm(layer, entry) {
  const form = document.createElement("div");
  form.className = "flex flex-col gap-2";
  L.DomEvent.disableClickPropagation(form);
  L.DomEvent.disableScrollPropagation(form);

  const addField = (label, element, property, onChange) => {
    const wrapper = document.createElement("label");
    wrapper.className = "flex flex-col gap-1";
    const span = document.createElement("span");
    span.textContent = label;
    element.value = entry[property] ?? "";
    element.addEventListener("input", () => {
      entry[property] = element.value;
      entry.dirty = true;
      onChange?.(element.value);
    });
    wrapper.append(span, element);
    form.appendChild(wrapper);
  };

  if (entry.shape === "Text") {
    const text = document.createElement("textarea");
    text.className = "textarea textarea-sm";
    // setText déclenche pm:textchange, qui met à jour entry.text
    addField("Texte", text, "text", (value) => layer.pm.setText(value));
    form.appendChild(buildCartographieTextStyleFields(layer, entry));
  } else {
    const title = document.createElement("input");
    title.type = "text";
    title.className = "input input-sm";
    title.placeholder = cartographieEditor.mode.titlePlaceholder || cartographieEditor.entity.title;
    addField("Titre", title, "title");

    const intro = cartographieEditor.introduction;
    if (intro) {
      // Civilisation, ville : l'introduction de la fiche, commune à tous les tracés (enregistrée avec « Save »)
      const wrapper = document.createElement("label");
      wrapper.className = "flex flex-col gap-1";
      const span = document.createElement("span");
      span.textContent = intro.label;
      const textarea = document.createElement("textarea");
      textarea.className = "textarea textarea-sm";
      textarea.rows = 4;
      textarea.value = intro.valeur;
      if (intro.maxLength) textarea.maxLength = intro.maxLength;
      textarea.addEventListener("input", () => {
        intro.valeur = textarea.value;
      });
      const aide = document.createElement("span");
      aide.className = "text-xs opacity-70";
      aide.textContent = "Celle de la fiche sur le site : la même pour tous les tracés.";
      wrapper.append(span, textarea, aide);
      form.appendChild(wrapper);
    } else {
      const description = document.createElement("textarea");
      description.className = "textarea textarea-sm";
      addField("Description", description, "description");
    }
  }

  // Couleur : sélecteur et code hexadécimal, synchronisés
  const colorField = document.createElement("div");
  colorField.className = "flex flex-col gap-1";
  const colorLabel = document.createElement("span");
  colorLabel.textContent = "Couleur";
  const colorRow = document.createElement("div");
  colorRow.className = "flex flex-row items-center gap-2";
  const color = document.createElement("input");
  color.type = "color";
  color.className = "h-8 w-12 shrink-0 cursor-pointer";
  color.value = entry.color ?? "";
  const hex = document.createElement("input");
  hex.type = "text";
  hex.className = "input input-sm font-mono";
  hex.maxLength = 7;
  hex.value = entry.color ?? "";
  const setColor = (value) => {
    entry.color = value;
    entry.colorAuto = false;
    entry.dirty = true;
    applyCartographieColor(layer, entry);
    defaut.hidden = !suitCouleurCivilisation(entry.shape);
    colorHint.hidden = true;
    marquerPastille();
  };
  // Pastilles de la palette : un clic applique la couleur, la pastille choisie est cerclée
  const palette = document.createElement("div");
  palette.style.cssText = "display:flex;flex-wrap:wrap;gap:0.25rem;max-width:14rem";
  palette.setAttribute("role", "group");
  palette.setAttribute("aria-label", "Palette de couleurs");
  const pastilles = CARTOGRAPHIE_PALETTE.map(([nom, valeur]) => {
    const pastille = document.createElement("button");
    pastille.type = "button";
    pastille.title = `${nom} (${valeur})`;
    pastille.setAttribute("aria-label", nom);
    pastille.dataset.couleur = valeur;
    pastille.style.cssText = "width:1.25rem;height:1.25rem;border-radius:9999px;cursor:pointer;padding:0";
    pastille.style.backgroundColor = valeur;
    pastille.style.border = "1px solid rgba(0, 0, 0, 0.25)";
    pastille.addEventListener("click", () => {
      color.value = hex.value = valeur;
      hex.classList.remove("input-error");
      setColor(valeur);
    });
    palette.appendChild(pastille);
    return pastille;
  });
  function marquerPastille() {
    const actuelle = (entry.color || "").toLowerCase();
    for (const pastille of pastilles) {
      const choisie = pastille.dataset.couleur === actuelle;
      pastille.setAttribute("aria-pressed", String(choisie));
      pastille.style.outline = choisie ? "2px solid currentColor" : "";
      pastille.style.outlineOffset = choisie ? "2px" : "";
    }
  }
  marquerPastille();
  color.addEventListener("input", () => {
    hex.value = color.value;
    hex.classList.remove("input-error");
    setColor(color.value);
  });
  hex.addEventListener("input", () => {
    const value = hex.value.trim().replace(/^#?/, "#").toLowerCase();
    const valid = /^#[0-9a-f]{6}$/.test(value);
    hex.classList.toggle("input-error", !valid);
    if (!valid) return;
    color.value = value;
    setColor(value);
  });
  // Retour à la couleur de la civilisation (ou du type si elle n'en a pas) : enregistrée sans couleur
  const defaut = document.createElement("button");
  defaut.type = "button";
  defaut.className = "btn btn-xs btn-ghost rounded-3xl self-start";
  defaut.textContent = cartographieEditor.civilisationColor ? "Couleur de la civilisation" : "Couleur par défaut";
  defaut.hidden = entry.colorAuto || !suitCouleurCivilisation(entry.shape);
  const colorHint = document.createElement("span");
  colorHint.className = "text-xs opacity-70";
  colorHint.textContent = cartographieEditor.civilisationColor
    ? "Couleur de la civilisation, suit ses changements"
    : "Couleur par défaut (la civilisation n'a pas de couleur)";
  colorHint.hidden = !entry.colorAuto;
  defaut.addEventListener("click", () => {
    entry.color = cartographieDefaultColor(entry.shape);
    entry.colorAuto = true;
    entry.dirty = true;
    applyCartographieColor(layer, entry);
    color.value = hex.value = entry.color;
    hex.classList.remove("input-error");
    defaut.hidden = true;
    colorHint.hidden = false;
    marquerPastille();
  });
  colorRow.append(color, hex);
  colorField.append(colorLabel, colorRow, palette, colorHint, defaut);
  form.appendChild(colorField);

  // Suppression locale, appliquée à l'API au clic sur "Save" (comme la gomme de geoman)
  const labels = cartographieEditor.mode.removeLabels || { Marker: "le marqueur", Text: "le texte" };
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn btn-sm btn-error rounded-3xl";
  remove.textContent = `Supprimer ${labels[entry.shape] || "la frontière"}`;
  remove.addEventListener("click", () => {
    entry.deleted = true;
    layer.closePopup();
    layer.remove();
  });
  form.appendChild(remove);

  return form;
}

function registerCartographieLayer(layer, shape, data) {
  const entry = {
    dbid: data.id ?? null,
    shape,
    title: data.title ?? "",
    description: data.description ?? "",
    text: data.text ?? "",
    // Texte : taille (vide : normale) et fond (vide : avec fond, rendu des anciens textes ; un nouveau texte est sans fond)
    textSize: data.text_size ?? null,
    textBackground: data.text_background ?? (data.id == null ? false : null),
    // Zoom où le texte a sa taille (vide : 1:1) ; un nouveau texte prend le zoom où il est posé
    textZoom: data.text_zoom ?? (data.id == null && cartographieEditor?.map ? Math.round(cartographieEditor.map.getZoom()) : null),
    // Figé : même taille à l'écran à tous les zooms
    textFixed: Boolean(data.text_fixed),
    color: data.color || cartographieDefaultColor(shape),
    // Sans couleur propre : enregistré sans couleur, suit celle de la civilisation
    colorAuto: !data.color && suitCouleurCivilisation(shape),
    dirty: data.id == null,
    deleted: false,
  };
  cartographieEditor.layers.set(layer, entry);
  applyCartographieColor(layer, entry);

  layer.on("pm:edit pm:dragend", () => {
    entry.dirty = true;
  });

  if (shape === "Text") {
    layer.on("pm:textchange", (e) => {
      if (entry.text === e.text) return;
      entry.text = e.text;
      entry.dirty = true;
    });
    // Pas de popup pendant la saisie directe du texte sur la carte
    layer.on("popupopen", () => {
      if (layer.pm.enabled()) layer.closePopup();
    });
  } else {
    layer.bindTooltip(() => escapeHtml(entry.title || cartographieEditor.entity.title), {
      className: "bg-base-100",
    });
  }
  layer.bindPopup(() => buildCartographieForm(layer, entry), {
    className: "customPopup",
    minWidth: 220,
  });
  return entry;
}

function renderCartographieContext(map, json, excludedIds) {
  if (!json) return;

  for (const subdata of json.polygons) {
    if (excludedIds.has(subdata.dbid)) continue;
    const coords = JSON.parse(subdata.coords);
    const isText = subdata.type === "Text";
    const layer = isText
      ? CartographieTextMarker(coords, subdata.text, subdata.color, { pmIgnore: true }, subdata.textStyle)
      : L.polygon(coords, { color: subdata.color, pmIgnore: true });
    const popup = isText ? subdata.popup : withZoneColor(subdata.popup, subdata.color);
    layer.addTo(map).bindPopup(popup, { className: "customPopup" });
  }

  for (const subdata of json.markers) {
    if (excludedIds.has(subdata.dbid)) continue;
    L.marker(JSON.parse(subdata.coords), { icon: subdata.icon, pmIgnore: true })
      .addTo(map) // [-z, x]
      .bindTooltip(subdata.tooltip, { className: "bg-base-100" })
      .bindPopup(subdata.popup, { className: "customPopup" });
  }
}

// Pendant le dessin, les couches existantes laissent passer les clics : sinon
// l'ouverture de leur popup stoppe le clic et geoman ne pose pas le point.
function setCartographieLayersInteractive(map, interactive) {
  if (!interactive) map.closePopup();
  map.eachLayer((layer) => {
    if (layer._pmTempLayer || layer instanceof L.DivOverlay) return;
    if (!interactive) layer.closeTooltip?.();
    const element = layer.getElement?.();
    if (element) element.style.pointerEvents = interactive ? "" : "none";
  });
}

function initCartographieEditor(map, pathname) {
  // Afficher l'erreur plutôt que de laisser l'éditeur bloqué sur "Chargement..."
  return setupCartographieEditor(map, pathname).catch((error) => {
    console.error(error);
    setEditorInfo("Erreur de l'éditeur : " + error.message, "badge-error");
  });
}

async function setupCartographieEditor(map, pathname) {
  // Centrer sur l'entité uniquement si l'URL ne fixe pas déjà la position
  const hasPosition = "x" in parseHash();

  let data;
  try {
    data = await loadCartographieEditorEntity(pathname);
  } catch (error) {
    console.error(error);
    setEditorInfo(error.message, "badge-error");
    return;
  }

  const context = await MarkersCivilisations(pathname.data).catch((error) => {
    console.error(error);
    return null;
  });

  if (!data) {
    renderCartographieContext(map, context, new Set());
    setEditorInfo("Aucune civilisation, ville, quartier, guerre ou ville à rendre destructible sélectionnée", "badge-warning");
    return;
  }

  const mode = CARTOGRAPHIE_EDITOR_MODES[data.type];
  const defaultColor = (CARTOGRAPHIE_TYPES_CIVILISATION.includes(data.type) && data.civilisationColor) || mode.defaultColor;
  cartographieEditor = {
    ...data, mode, defaultColor, map, layers: new Map(), introduction: cartographieIntroduction(data.type, data.entity),
  };

  renderCartographieContext(
    map,
    context,
    new Set(data.cartographies.map((carto) => carto.id)),
  );

  const editableLayer = L.featureGroup().addTo(map);
  for (const carto of data.cartographies) {
    const coords = JSON.parse(carto.coordinates);
    const color = carto.color || defaultColor;
    let layer;
    if (carto.shape_type === "Marker") {
      layer = L.marker(coords, { icon: CartographieMarkerIcon(color), pmIgnore: false });
    } else if (carto.shape_type === "Text") {
      layer = L.marker(coords, { textMarker: true, text: carto.text || "", pmIgnore: false });
    } else {
      layer = L.polygon(coords, { color, pmIgnore: false });
    }
    layer.addTo(editableLayer);
    registerCartographieLayer(layer, carto.shape_type, carto);
  }

  suivreZoomTextesEditeur(map);
  map.pm.setLang("fr");
  map.pm.addControls({
    position: "topleft",
    drawMarker: mode.shapes.includes("Marker"),
    drawPolygon: mode.shapes.includes("Polygon"),
    drawRectangle: mode.shapes.includes("Rectangle"),
    drawPolyline: false,
    drawCircle: false,
    drawCircleMarker: false,
    drawText: mode.shapes.includes("Text"),
    cutPolygon: false,
    rotateMode: false,
    editMode: true,
    dragMode: true,
    removalMode: true,
  });
  // Boutons de dessin au style des boutons de zoom (ui/zoom.js) : mêmes classes, réglages dans minedmap.css
  document.querySelectorAll(".leaflet-pm-toolbar a.leaflet-buttons-control-button").forEach((bouton) => {
    bouton.classList.add("carte-outil", "carte-outil-dessin", "btn", "bg-base-200", "rounded-box", "rounded-3xl");
  });
  map.pm.setGlobalOptions({
    layerGroup: editableLayer,
    markerStyle: { icon: CartographieMarkerIcon(defaultColor) },
    pathOptions: { color: defaultColor },
  });
  highlightLayerControlEditor();

  map.on("pm:globaldrawmodetoggled", (e) => {
    setCartographieLayersInteractive(map, !e.enabled);
  });

  map.on("pm:create", (e) => {
    // Dessin en continu : la nouvelle couche ne doit pas non plus bloquer les clics
    if (map.pm.globalDrawModeEnabled()) {
      const element = e.layer.getElement?.();
      if (element) element.style.pointerEvents = "none";
    }
    // Mode opt-in (voir editor.minedmap.js) : rendre la nouvelle couche éditable
    e.layer.options.pmIgnore = false;
    L.PM.reInitLayer(e.layer);
    registerCartographieLayer(e.layer, e.shape, {
      // Frontière de ville ou de quartier, zone de conflit : titrée d'après l'entité ; marqueur, élément destructible
      // et zone commerciale : à nommer
      title: ["ville", "quartier", "guerre"].includes(data.type) ? data.entity.title : "",
    });
    if (e.shape === "Text") {
      // En opt-in, geoman n'a pas pu activer la saisie au moment du dessin
      e.layer.pm.enable();
      e.layer.pm.focus();
      e.layer.pm._disableOnBlur();
    } else {
      e.layer.openPopup();
    }
  });

  map.on("pm:remove", (e) => {
    const entry = cartographieEditor.layers.get(e.layer);
    if (entry) entry.deleted = true;
  });

  window.addEventListener("beforeunload", (event) => {
    if (hasPendingCartographieChanges()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  setEditorInfo(`${mode.label} : ${data.entity.title}`, "badge-primary");

  if (!hasPosition) {
    const target = data.cartographies[0]
      ? JSON.parse(data.cartographies[0].coordinates)
      : null;
    if (data.type !== "civilisation" && data.entity.x != null) {
      map.setView([-data.entity.z, data.entity.x], map.getZoom());
    } else if (target) {
      map.setView(Array.isArray(target[0]) ? target[0] : target, map.getZoom());
    }
  }

  if (!(await shardApiToken())) {
    setEditorInfo(
      "Non connecté : " + (shardApiAuthError() || "ouvrez l'éditeur depuis le site Tetrago pour sauvegarder"),
      "badge-warning",
    );
  }
}

function hasPendingCartographieChanges() {
  if (!cartographieEditor) return false;
  if (introductionModifiee()) return true;
  for (const entry of cartographieEditor.layers.values()) {
    if (entry.deleted ? entry.dbid : entry.dirty) return true;
  }
  return false;
}

async function saveCartographie() {
  if (!cartographieEditor) return;
  const { type, typeId, dimension, layers } = cartographieEditor;
  const errors = [];
  let count = 0;

  if (introductionModifiee()) {
    try {
      await enregistrerIntroduction();
      count++;
    } catch (error) {
      console.error(error);
      errors.push(`${cartographieEditor.introduction.label} : ${error.message}`);
    }
  }

  // Séquentiel : l'état local est mis à jour après chaque succès, un nouvel
  // essai après une erreur ne recrée donc pas de doublons.
  for (const [layer, entry] of layers) {
    try {
      // Un texte vidé équivaut à une suppression
      if (entry.shape === "Text" && !entry.deleted && !entry.text.trim()) {
        entry.deleted = true;
        layer.remove();
      }
      if (entry.deleted) {
        if (entry.dbid) {
          await shardApiRequest("DELETE", `/cartographie/delete/${entry.dbid}`);
          count++;
        }
        layers.delete(layer);
        continue;
      }
      if (!entry.dirty) continue;

      const body = {
        title: entry.title,
        description: entry.description,
        text: entry.shape === "Text" ? entry.text : null,
        ...(entry.shape === "Text"
          ? {
            text_size: entry.textSize ?? CartographieTextDefaultSize,
            text_background: entry.textBackground !== false,
            text_zoom: CartographieTextZoom(entry.textZoom),
            text_fixed: Boolean(entry.textFixed),
          }
          : {}),
        // "" : aucune couleur, la carte prend celle de la civilisation
        color: entry.colorAuto ? "" : entry.color,
        shape_type: entry.shape,
        coordinates: cartographieCoordinates(layer, entry.shape),
      };
      if (entry.dbid) {
        await shardApiRequest("PUT", `/cartographie/update/${entry.dbid}`, body);
      } else {
        const res = await shardApiRequest("POST", "/cartographie/create", {
          ...body,
          type,
          type_id: typeId,
          dimension_id: dimension.id,
        });
        entry.dbid = res.cartographie.id;
      }
      entry.dirty = false;
      count++;
    } catch (error) {
      console.error(error);
      errors.push(`${entry.title || entry.shape} : ${error.message}`);
    }
  }

  if (errors.length) {
    swal({
      title: "Oops...",
      text: errors.join("\n"),
      type: "error",
      confirmButtonColor: "#b3263a",
      confirmButtonText: "Ok",
    });
  } else {
    // La connexion a pu être rétablie entre-temps : le badge « Non connecté » n'a plus lieu d'être
    setEditorInfo(`${cartographieEditor.mode.label} : ${cartographieEditor.entity.title}`, "badge-primary");
    swal({
      title: "",
      text: count ? "Modifications enregistrées" : "Aucune modification à enregistrer",
      type: "success",
      confirmButtonColor: "#2e4fb0",
      confirmButtonText: "Ok",
    });
  }
}

function CancelButton() {
  swal(
    {
      title: "Annulation",
      text: "Êtes vous sur de vouloir annuler les modifications non enregistrées ?",
      type: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b3263a",
      confirmButtonText: "Oui",
      cancelButtonText: "Non",
      closeOnConfirm: true,
    },
    function () {
      cartographieEditor = null; // pas d'alerte beforeunload
      location.reload();
    },
  );
}

// Page ShardUI-2 de l'entité éditée
function cartographieEditorBackUrl() {
  const base = String(window.UI_BASE_URL || "").replace(/\/$/, "");
  if (!cartographieEditor) return base || "/";
  const { type, typeId, entity } = cartographieEditor;
  if (type === "guerre") return `${base}/guerre/${typeId}`;
  if (type === "quartier") return `${base}/quartier/${typeId}`;
  if (["ville", "destructible", "commerciale"].includes(type)) return `${base}/civilisation/${entity.civilisation_id}/ville/${typeId}`;
  return `${base}/civilisation/${typeId}`;
}

function BackButton() {
  const leave = () => {
    const url = cartographieEditorBackUrl();
    cartographieEditor = null; // pas d'alerte beforeunload
    // Ouvert depuis ShardUI-2 (window.open) : la page d'origine est restée ouverte
    if (window.opener && !window.opener.closed) {
      window.close();
      if (window.closed) return;
    }
    window.location.href = url;
  };

  if (!hasPendingCartographieChanges()) {
    leave();
    return;
  }
  swal(
    {
      title: "Retour",
      text: "Des modifications ne sont pas enregistrées. Quitter l'éditeur quand même ?",
      type: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b3263a",
      confirmButtonText: "Quitter",
      cancelButtonText: "Rester",
      closeOnConfirm: true,
    },
    leave,
  );
}
