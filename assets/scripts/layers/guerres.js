/**
 * Calque « Guerres » : zones de conflit (cartographies de type "guerre") des guerres publiques,
 * rouges pendant la guerre, grises une fois terminée (Shard-API /guerres/list, voir shard-api.js).
 * Les zones sont tracées dans l'éditeur ({dimension}-editor-civilisations?guerre=ID).
 *
 * S'y ajoutent les bâtiments (marqueurs à flamme) et zones (contour en pointillés) destructibles des villes
 * publiques (cartographies de type "destructible", tracées avec ?destructible=ID de la ville) : ce qu'une guerre RP
 * autorise à détruire. La popup signale une ville dont la civilisation est engagée dans une guerre en cours.
 *
 * Les villes publiques de la dimension sont aussi marquées (capitale ou ville, comme le calque Civilisations), pour
 * situer fronts, cibles et troupes ; la popup d'une ville engagée nomme ses guerres en cours.
 * UI_BASE_URL est déclarée par shard-api.js.
 */

const GUERRE_ZONE_COLORS = { en_cours: "#b3263a", terminee: "#6b7280" };

async function fetchGuerresPosts(world) {
  const [guerres, cartographies, dimensions, civilisations] = await Promise.all([
    shardApiGet("/guerres/list"),
    shardApiGet("/cartographie/list?limit=1000"),
    shardApiGet("/cartographie/dimensions/read?limit=1000"),
    shardApiGetOptional("/civilisations/list?limit=1000", []),
  ]);

  const dimension = dimensions.find(
    (d) => (d.link || "").toLowerCase() === String(world).toLowerCase(),
  );

  // Villes des civilisations publiques : { ville, civilisation } par id de ville
  const villes = new Map();
  for (const { civilisation, villes: liste } of civilisations) {
    if (!civilisation.is_public) continue;
    for (const ville of liste || []) {
      if (ville.is_public !== false) villes.set(ville.id, { ville, civilisation });
    }
  }

  // Guerres en cours où chaque civilisation est engagée
  const enGuerre = new Map();
  for (const entry of guerres) {
    if (entry.guerre.status !== "en_cours") continue;
    for (const belligerant of [...(entry.camps.attaquant || []), ...(entry.camps.defenseur || [])]) {
      if (belligerant.status !== "engage" || belligerant.entite.type !== "civilisation") continue;
      const liste = enGuerre.get(belligerant.entite.id) || [];
      liste.push(entry.guerre);
      enGuerre.set(belligerant.entite.id, liste);
    }
  }

  const deLaDimension = (carto) => dimension && carto.dimension_id === dimension.id;
  return {
    dimension: dimension,
    guerres: new Map(guerres.map((entry) => [entry.guerre.id, entry])),
    zones: cartographies.filter((carto) => deLaDimension(carto) && carto.type === "guerre"),
    destructibles: cartographies.filter((carto) => deLaDimension(carto) && carto.type === "destructible" && villes.has(carto.type_id)),
    villes: villes,
    enGuerre: enGuerre,
  };
}

// Couleur des camps dans les fiches (mêmes teintes que les pastilles de troupes, troupes.js)
const GUERRE_CAMPS = { attaquant: { label: "attaquant", couleur: "#dc2626" }, defenseur: { label: "défenseur", couleur: "#2563eb" } };

// Guerres en cours d'une ville ou d'une cible, une ligne chacune vers sa fiche
function guerresLignes(guerres) {
  return guerres.length
    ? `<div class="fiche-liste">${guerres.map((guerre) => ficheLigne({ point: GUERRE_ZONE_COLORS.en_cours, texte: guerre.title, lien: `${UI_BASE_URL}/guerre/${guerre.id}`, fin: "en cours" })).join("")}</div>`
    : "";
}

function destructiblePopup(element, { ville, civilisation }, guerres) {
  const genre = element.shape_type === "Marker" ? "Bâtiment" : "Zone";
  const villeUrl = `${UI_BASE_URL}/civilisation/${civilisation.id}/ville/${ville.id}`;
  return fichePopup({
    couleur: element.color || DestructibleDefaultColor,
    icone: "fa-solid fa-fire",
    surtitre: `${genre} destructible · ${ville.title}`,
    titre: element.title || (genre === "Bâtiment" ? "Bâtiment sans nom" : "Zone sans nom"),
    pastilles: [
      fichePastille({ texte: civilisation.title, point: CivilisationColor(civilisation) }),
      guerres.length > 0 && fichePastille({ texte: "Menacé", icone: "fa-solid fa-triangle-exclamation", titre: "Sa civilisation est engagée dans une guerre en cours" }),
    ],
    contenu: (element.description ? `<p class="fiche-texte">${escapeHtml(element.description)}</p>` : "") + guerresLignes(guerres),
    actions: [{ texte: "Voir la ville", lien: villeUrl, principal: true }],
  });
}

function villeGuerrePopup({ ville, civilisation }, guerres) {
  const villeUrl = `${UI_BASE_URL}/civilisation/${civilisation.id}/ville/${ville.id}`;
  return fichePopup({
    couleur: CivilisationColor(civilisation),
    icone: ville.is_capital ? "fa-solid fa-crown" : "fa-solid fa-city",
    surtitre: `${ville.is_capital ? "Capitale" : "Ville"} · ${civilisation.title}`,
    titre: ville.title,
    lien: villeUrl,
    pastilles: [
      guerres.length > 0
        ? fichePastille({ valeur: guerres.length, texte: guerres.length > 1 ? "guerres en cours" : "guerre en cours", icone: "fa-solid fa-shield-halved" })
        : fichePastille({ texte: "En paix", icone: "fa-solid fa-dove" }),
    ],
    contenu: guerresLignes(guerres),
    pied: ficheCoordonnees(ville.x, ville.z),
    actions: [{ texte: "Voir la ville", lien: villeUrl, principal: true }],
  });
}

function guerrePopup(entry, zone) {
  const guerre = entry.guerre;
  const terminee = guerre.status === "terminee";
  const camps = ["attaquant", "defenseur"].flatMap((camp) =>
    (entry.camps[camp] || [])
      .filter((belligerant) => belligerant.status === "engage" || belligerant.is_leader)
      .map((belligerant) => ficheLigne({ point: GUERRE_CAMPS[camp].couleur, texte: belligerant.entite.title, fin: GUERRE_CAMPS[camp].label })));
  const guerreUrl = `${UI_BASE_URL}/guerre/${guerre.id}`;
  return fichePopup({
    couleur: terminee ? GUERRE_ZONE_COLORS.terminee : zone.color || GUERRE_ZONE_COLORS.en_cours,
    icone: "fa-solid fa-flag",
    surtitre: `${zone.title && zone.title !== guerre.title ? zone.title : "Champ de bataille"} · ${terminee ? "terminée" : "en cours"}`,
    titre: guerre.title,
    lien: guerreUrl,
    contenu: (camps.length ? `<div class="fiche-liste">${camps.join("")}</div>` : "")
      + (zone.description ? `<p class="fiche-texte">${escapeHtml(zone.description)}</p>` : ""),
    actions: [{ texte: "Voir la guerre", lien: guerreUrl, principal: true }],
  });
}

async function MarkersGuerres(world) {
  const datas = await fetchGuerresPosts(world);
  const polygons = [];
  const markers = [];
  if (!datas.dimension) {
    return { polygons: polygons, markers: markers };
  }

  for (const zone of datas.zones) {
    // Seules les guerres publiques (en cours ou terminées) sont renvoyées par /guerres/list
    const entry = datas.guerres.get(zone.type_id);
    if (!entry) continue;
    const color = entry.guerre.status === "terminee" ? GUERRE_ZONE_COLORS.terminee : zone.color || GUERRE_ZONE_COLORS.en_cours;
    const popup = guerrePopup(entry, zone);
    const tooltip = `<b class="">${escapeHtml(entry.guerre.title)}${zone.title && zone.title !== entry.guerre.title ? " - " + escapeHtml(zone.title) : ""}</b>`;

    if (zone.shape_type === "Marker") {
      markers.push({
        type: "Markers",
        dbid: zone.id,
        option: "guerre",
        coords: zone.coordinates,
        icon: CartographieMarkerIcon(color),
        popup: popup,
        tooltip: tooltip,
      });
    } else {
      polygons.push({
        type: zone.shape_type,
        dbid: zone.id,
        option: "guerre",
        coords: zone.coordinates,
        color: color,
        text: zone.text,
        popup: popup,
        tooltip: tooltip,
      });
    }
  }

  for (const lieu of datas.villes.values()) {
    const { ville, civilisation } = lieu;
    if (ville.dimension_id !== datas.dimension.id || ville.x == null || ville.z == null) continue;
    const guerres = datas.enGuerre.get(civilisation.id) || [];
    markers.push({
      type: "Markers",
      dbid: ville.id,
      option: "ville",
      coords: JSON.stringify([-ville.z, ville.x]), // [-z, x]
      icon: ville.is_capital ? CapitaleIcon : CityIcon,
      popup: villeGuerrePopup(lieu, guerres),
      tooltip: `<b class="">${guerres.length ? "⚔ " : ""}${escapeHtml(civilisation.title)} - ${escapeHtml(ville.title)}</b>`,
    });
  }

  for (const element of datas.destructibles) {
    const lieu = datas.villes.get(element.type_id);
    const guerres = datas.enGuerre.get(lieu.civilisation.id) || [];
    const color = element.color || DestructibleDefaultColor;
    const popup = destructiblePopup(element, lieu, guerres);
    const nom = element.title || lieu.ville.title;
    const tooltip = `<b class="">${guerres.length ? "⚠ " : ""}Destructible · ${escapeHtml(nom)}</b>`;

    if (element.shape_type === "Marker") {
      markers.push({
        type: "Markers",
        dbid: element.id,
        option: "destructible",
        coords: element.coordinates,
        icon: DestructibleMarkerIcon(color),
        popup: popup,
        tooltip: tooltip,
      });
    } else {
      polygons.push({
        type: element.shape_type,
        dbid: element.id,
        option: "destructible",
        coords: element.coordinates,
        color: color,
        // Pointillés : à ne pas confondre avec une zone de conflit ; plus marqué quand la ville est menacée
        style: { dashArray: "6 6", weight: guerres.length ? 4 : 2, fillOpacity: guerres.length ? 0.35 : 0.15 },
        popup: popup,
        tooltip: tooltip,
      });
    }
  }

  return { polygons: polygons, markers: markers };
}
