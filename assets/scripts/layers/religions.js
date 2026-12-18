/**
 * Couche "religions" construite à partir de Shard-API (voir shard-api.js).
 *
 * Pour chaque ville (publique) de la dimension affichée : les religions
 * présentes et leur influence (/religions/list). Le marqueur et la frontière
 * de la ville prennent la couleur de la religion majoritaire ; la popup
 * détaille la répartition. Couleurs identiques à ShardUI-2 (ReligionColor,
 * voir markers.js). Seules les religions publiques sont affichées.
 * Les villes sans religion (publique) sont affichées en gris.
 */

const SANS_RELIGION_COLOR = "#9ca3af";

async function fetchReligionsPosts(world) {
  const [religions, cartographies, dimensions, villes] = await Promise.all([
    shardApiGet("/religions/list?limit=1000"),
    shardApiGet("/cartographie/list?limit=1000"),
    shardApiGet("/cartographie/dimensions/read?limit=1000"),
    // Toutes les villes, pour afficher aussi celles sans religion (sans bloquer la couche en cas d'erreur)
    shardApiGet("/civilisations/villes/list?limit=1000").catch((error) => {
      console.error(error);
      return [];
    }),
  ]);

  const dimension = dimensions.find(
    (d) => (d.link || "").toLowerCase() === String(world).toLowerCase(),
  );
  const dimensionId = dimension ? dimension.id : null;

  return {
    religions: religions.filter((rel) => rel.religion.is_public),
    cartographies: cartographies.filter(
      (carto) => carto.dimension_id === dimensionId && carto.type === "ville",
    ),
    villes: villes,
    dimension: dimension,
  };
}

// Regroupe les religions par ville, triées par influence décroissante.
// Chaque ville publique de la dimension est présente, avec une liste vide si elle n'a aucune religion.
function religionsByVille(datas) {
  const villes = new Map();

  for (const ville of datas.villes) {
    if (!datas.dimension || ville.dimension_id !== datas.dimension.id) continue;
    if (ville.is_public === false) continue;
    villes.set(ville.id, { ville, religions: [] });
  }

  for (const data of datas.religions) {
    for (const { ville, villes_religions } of data.villes) {
      if (!datas.dimension || ville.dimension_id !== datas.dimension.id) continue;
      if (ville.is_public === false) continue;

      const entry = villes.get(ville.id) ?? { ville, religions: [] };
      entry.religions.push({ ...data.religion, influence: villes_religions.influence });
      villes.set(ville.id, entry);
    }
  }

  for (const entry of villes.values()) {
    entry.religions.sort((a, b) => (b.influence ?? 0) - (a.influence ?? 0));
  }
  return villes;
}

function formatInfluence(influence) {
  if (influence == null) return "?";
  return `${Number(influence).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

function religionsPopup(ville, religions) {
  const dominante = religions[0];
  const villeUrl = `${UI_BASE_URL}/civilisation/${ville.civilisation_id}/ville/${ville.id}`;
  const total = religions.reduce((somme, religion) => somme + Math.max(0, religion.influence ?? 0), 0);
  const barre = religions.length
    ? `<div class="fiche-barre">${religions.map((religion) =>
      `<span title="${escapeHtml(religion.title)} : ${formatInfluence(religion.influence)}" style="width: ${(Math.max(0, religion.influence ?? 0) / Math.max(100, total)) * 100}%; background-color: ${ficheCouleur(ReligionColor(religion))};"></span>`).join("")}</div>`
    : "";
  const lignes = religions.map((religion) => ficheLigne({
    point: ReligionColor(religion),
    texte: religion.title,
    lien: `${UI_BASE_URL}/religion/${religion.id}`,
    fin: formatInfluence(religion.influence),
  }));
  return fichePopup({
    couleur: dominante ? ReligionColor(dominante) : SANS_RELIGION_COLOR,
    icone: dominante ? ficheIcone(dominante.icon, "fa-solid fa-place-of-worship") : "fa-solid fa-place-of-worship",
    surtitre: `Religions · ${ville.title}`,
    titre: dominante ? (religions.length > 1 ? `${dominante.title} domine` : dominante.title) : "Sans religion",
    lien: dominante ? `${UI_BASE_URL}/religion/${dominante.id}` : "",
    contenu: religions.length
      ? `${barre}<div class="fiche-liste">${lignes.join("")}</div><p class="fiche-texte" style="font-size: 0.8rem;">D'après les lieux de culte déclarés dans la ville (score RP).</p>`
      : `<p class="fiche-texte">Aucun lieu de culte n'a encore été déclaré dans cette ville.</p>`,
    actions: [{ texte: "Voir la ville", lien: villeUrl, principal: true }, dominante && { texte: "Religion", lien: `${UI_BASE_URL}/religion/${dominante.id}` }],
  });
}

async function MarkersReligions(world) {
  const datas = await fetchReligionsPosts(world);
  const polygons = [];
  const markers = [];

  for (const { ville, religions } of religionsByVille(datas).values()) {
    const dominant = religions[0];
    const color = dominant ? ReligionColor(dominant) : SANS_RELIGION_COLOR;
    const popup = religionsPopup(ville, religions);
    const tooltip = dominant
      ? `<b class="">${escapeHtml(ville.title)} - ${escapeHtml(dominant.title)} (${formatInfluence(dominant.influence)})</b>`
      : `<b class="">${escapeHtml(ville.title)} - Sans religion</b>`;

    // Marqueur Ville
    if (ville.x != null && ville.z != null) {
      markers.push({
        type: "Markers",
        option: "religion",
        coords: JSON.stringify([-ville.z, ville.x]), // [-z, x]
        icon: ReligionIcon(color),
        popup: popup,
        tooltip: tooltip,
      });
    }

    // Frontières Ville, colorées selon la religion majoritaire
    datas.cartographies
      .filter((carto) => carto.type_id === ville.id && ["Polygon", "Rectangle"].includes(carto.shape_type))
      .forEach((carto) => {
        polygons.push({
          type: carto.shape_type,
          dbid: carto.id,
          option: "religion",
          coords: carto.coordinates,
          color: color,
          popup: popup,
          tooltip: tooltip,
        });
      });
  }

  return { polygons: polygons, markers: markers };
}
