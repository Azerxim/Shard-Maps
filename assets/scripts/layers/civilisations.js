/**
 * Reconstruit, côté navigateur, la structure jadis produite par
 * assets/api/get/civilisations.php à partir de Shard-API (voir shard-api.js).
 *
 * Limites connues par rapport à l'ancien script PHP, faute d'équivalent
 * dans le nouveau modèle de données (Shard-API/api/db/models.py) :
 *  - `inactif` (civilisation/ville) : une civilisation rendue inactive par la modération (is_inactive) est
 *    privée d'office, comme ses villes et ses quartiers ; le filtre is_public suffit à la retirer de la carte.
 *  - `parc` (ville/quartier) n'existe plus : toujours considéré à "0".
 * Ajuster ce mapping si ces champs sont réintroduits côté API.
 */

// Données facultatives : leur échec ne doit pas empêcher l'affichage des civilisations
function shardApiGetOptional(path, fallback) {
  return shardApiGet(path).catch((error) => {
    console.error(error);
    return fallback;
  });
}

// Mention du pied des fiches : personnages dont la résidence est cette ville ou ce quartier
function habitantsLine(count) {
  if (!count) return "";
  return `<span>${count} personnage${count > 1 ? "s" : ""} y réside${count > 1 ? "nt" : ""}</span>`;
}

// Pastilles d'une ville : habitants (unités civiles du score RP), soldats (unités militaires), religion majoritaire
function villePastilles(ville, soldats) {
  const habitants = Number(ville.population) || 0;
  const religion = [...(ville.religions || [])].sort((a, b) => (b.influence ?? 0) - (a.influence ?? 0))[0];
  return [
    habitants > 0 && fichePastille({ valeur: habitants, texte: habitants > 1 ? "habitants" : "habitant", icone: "fa-solid fa-people-group", titre: "Unités civiles des bâtiments de la ville (score RP)" }),
    soldats > 0 && fichePastille({ valeur: soldats, texte: soldats > 1 ? "soldats" : "soldat", icone: "fa-solid fa-shield-halved", titre: "Unités militaires de la ville (score RP)" }),
    religion && fichePastille({ texte: religion.title, point: ReligionColor(religion), titre: `Religion majoritaire (${Number(religion.influence ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %)` }),
  ];
}

async function fetchCivilisationsPosts(world) {
  const [civilisations, cartographies, dimensions, currentUser, quartiers, habitantsVilles, habitantsQuartiers, armees] =
    await Promise.all([
      shardApiGet("/civilisations/list?limit=1000"),
      shardApiGet("/cartographie/list?limit=1000"),
      shardApiGet("/cartographie/dimensions/read?limit=1000"),
      shardApiCurrentUser(),
      shardApiGetOptional("/civilisations/quartiers/list?limit=1000", []),
      // { id de la ville (ou du quartier): nombre de personnages }
      shardApiGetOptional("/personnages/habitants/ville", {}),
      shardApiGetOptional("/personnages/habitants/quartier", {}),
      // { id de la ville: soldats } (score RP)
      shardApiGetOptional("/score-rp/armees", {}),
    ]);

  const dimension = dimensions.find(
    (d) => (d.link || "").toLowerCase() === String(world).toLowerCase(),
  );
  const dimensionId = dimension ? dimension.id : null;

  console.log({
    civilisations: civilisations,
    cartographies: cartographies,
    dimensions: dimensions,
    currentUser: currentUser,
    dimension: dimension,
  });

  const posts = {
    civilisations: civilisations.filter((civ) => civ.civilisation.is_public),
    cartographies: cartographies.filter(
      (carto) => carto.dimension_id === dimensionId,
    ),
    dimension: dimension,
    quartiers: quartiers.filter((quartier) => quartier.is_public !== false),
    habitants: { villes: habitantsVilles || {}, quartiers: habitantsQuartiers || {} },
    armees: armees || {},
  };

  return posts;
}

async function MarkersCivilisations(world) {
  const datas = await fetchCivilisationsPosts(world);
  let polygons = [];
  let markers = [];
  let popup, tooltip, icon;
  // console.log({ world: world, datas: datas });

  for (const one in datas.civilisations) {
    let data = datas.civilisations[one];
    let civilisation = data.civilisation;
    let civ_carto = datas.cartographies.filter(
      (carto) =>
        carto.type_id === civilisation.id && carto.type === "civilisation",
    );
    let villes = data.villes;
    // Couleur de la civilisation : celle de ses marqueurs, villes et quartiers qui n'ont pas de couleur propre
    const civColor = CivilisationColor(civilisation);
    const civUrl = `${UI_BASE_URL}/civilisation/${civilisation.id}`;
    // Description de la fiche (celle de la page du site), reprise dans les popups de la civilisation
    const civDescription = descriptionPopup(civilisation.description, civUrl);
    // Recherche « Aller à… » (pages/map.js) : la civilisation mène à sa capitale, à défaut à l'un de ses tracés
    const civRecherche = { titre: civilisation.title, type: "Civilisation" };

    // Pastilles de la civilisation : ses villes publiques et leurs habitants
    const villesPubliques = (villes || []).filter((ville) => ville.is_public !== false);
    const habitantsCiv = villesPubliques.reduce((total, ville) => total + (Number(ville.population) || 0), 0);
    const civPastilles = [
      villesPubliques.length > 0 && fichePastille({ valeur: villesPubliques.length, texte: villesPubliques.length > 1 ? "villes" : "ville", icone: "fa-solid fa-city" }),
      habitantsCiv > 0 && fichePastille({ valeur: habitantsCiv, texte: habitantsCiv > 1 ? "habitants" : "habitant", icone: "fa-solid fa-people-group" }),
    ];

    // Marqueurs (et éventuels polygones) de la civilisation
    civ_carto.forEach((carto) => {
      popup = fichePopup({
        couleur: carto.color || civColor || VilleDefaultColor,
        icone: ficheIcone(civilisation.icon, "fa-solid fa-flag"),
        surtitre: carto.title ? `Civilisation · ${carto.title}` : "Civilisation",
        titre: civilisation.title,
        lien: civUrl,
        pastilles: civPastilles,
        contenu: civDescription,
        actions: [{ texte: "Voir la civilisation", lien: civUrl, principal: true }],
      });
      tooltip = `<b class="">${escapeHtml(civilisation.title)}${carto.title ? " - " + escapeHtml(carto.title) : ""}</b>`;

      if (carto.shape_type === "Marker") {
        markers.push({
          type: "Markers",
          dbid: carto.id,
          option: "civ",
          coords: carto.coordinates,
          icon: CartographieMarkerIcon(carto.color || civColor),
          popup: popup,
          tooltip: tooltip,
          recherche: [{ ...civRecherche, priorite: 1 }],
        });
      } else {
        polygons.push({
          type: carto.shape_type,
          dbid: carto.id,
          option: "civ",
          coords: carto.coordinates,
          // Les textes gardent leur couleur claire par défaut, lisible sur la carte
          color: carto.shape_type === "Text" ? carto.color : carto.color || civColor,
          text: carto.text,
          textStyle: CartographieTextStyleOf(carto),
          popup: popup,
          tooltip: tooltip,
          recherche: [{ ...civRecherche, priorite: 0 }],
        });
      }
    });

    // Villes (uniquement celles de la dimension affichée)
    for (let ville in villes) {
      let subdata = villes[ville];
      if (!datas.dimension || subdata.dimension_id !== datas.dimension.id) continue;
      const villeUrl = `${UI_BASE_URL}/civilisation/${civilisation.id}/ville/${subdata.id}`;
      // Introduction de la ville (saisie dans sa fenêtre « Modifier » sur le site), à défaut un extrait de sa description
      const villeDescription = subdata.introduction
        ? introductionPopup(subdata.introduction, villeUrl)
        : descriptionPopup(subdata.description, villeUrl);
      const villeFiche = (couleur, surtitre) => fichePopup({
        couleur: couleur,
        icone: subdata.is_capital == "1" ? "fa-solid fa-crown" : "fa-solid fa-city",
        surtitre: surtitre,
        titre: subdata.title,
        lien: villeUrl,
        pastilles: villePastilles(subdata, datas.armees[subdata.id]),
        contenu: villeDescription,
        pied: ficheCoordonnees(subdata.x, subdata.z) + habitantsLine(datas.habitants.villes[subdata.id]),
        actions: [
          { texte: "Voir la ville", lien: villeUrl, principal: true },
          { texte: "Civilisation", lien: civUrl },
        ],
      });
      const villeSurtitre = `${subdata.is_capital == "1" ? "Capitale" : "Ville"} · ${civilisation.title}`;
      popup = villeFiche(civColor || VilleDefaultColor, villeSurtitre);
      tooltip = `<b class="">${escapeHtml(civilisation.title)} - ${escapeHtml(subdata.title)}</b>`;
      if (subdata.is_capital == "1") {
        icon = CapitaleIcon;
      } else {
        icon = CityIcon;
      }

      // Marker Ville
      markers.push({
        type: "Markers",
        option: "civ",
        // authorisation: data.authorisation,
        coords:
          "[" + parseInt(-1 * subdata.z) + "," + parseInt(subdata.x) + "]",
        icon: icon,
        popup: popup,
        tooltip: tooltip,
        recherche: [
          { titre: subdata.title, type: subdata.is_capital == "1" ? "Capitale" : "Ville", detail: civilisation.title },
          ...(subdata.is_capital == "1" ? [{ ...civRecherche, priorite: 2 }] : []),
        ],
      });

      // Frontières Ville
      let ville_carto = datas.cartographies.filter(
        (carto) => carto.type_id === subdata.id && carto.type === "ville",
      );
      ville_carto.forEach((polygon) => {
        popup = villeFiche(
          polygon.color || civColor || VilleDefaultColor,
          polygon.title && polygon.title !== subdata.title ? `${polygon.title} · ${subdata.title}` : villeSurtitre,
        );
        tooltip = ``;
        polygons.push({
          type: polygon.shape_type,
          dbid: polygon.id,
          option: "civ",
          // authorisation: data.authorisation,
          coords: polygon.coordinates,
          color: polygon.color || civColor || VilleDefaultColor,
          text: polygon.text,
          icon: icon,
          popup: popup,
          tooltip: tooltip,
        });
      });

      // Quartiers de la ville : marqueur au centre et frontières
      const quartiers = datas.quartiers.filter((quartier) => quartier.ville_id === subdata.id);
      for (const quartier of quartiers) {
        const quartierUrl = `${UI_BASE_URL}/quartier/${quartier.id}`;
        const quartierPopup = fichePopup({
          couleur: civColor || QuartierDefaultColor,
          icone: "fa-solid fa-map-location-dot",
          surtitre: `Quartier · ${subdata.title}`,
          titre: quartier.title,
          lien: quartierUrl,
          contenu: descriptionPopup(quartier.description, quartierUrl),
          pied: ficheCoordonnees(quartier.x, quartier.z) + habitantsLine(datas.habitants.quartiers[quartier.id]),
          actions: [
            { texte: "Voir le quartier", lien: quartierUrl, principal: true },
            { texte: "Ville", lien: villeUrl },
          ],
        });

        if (quartier.x != null && quartier.z != null) {
          markers.push({
            type: "Markers",
            option: "quartier",
            coords: JSON.stringify([-quartier.z, quartier.x]), // [-z, x]
            icon: QuartierIcon,
            popup: quartierPopup,
            tooltip: `<b class="">${escapeHtml(subdata.title)} - ${escapeHtml(quartier.title)}</b>`,
            recherche: [{ titre: quartier.title, type: "Quartier", detail: subdata.title }],
          });
        }

        datas.cartographies
          .filter((carto) => carto.type === "quartier" && carto.type_id === quartier.id)
          .forEach((polygon) => {
            polygons.push({
              type: polygon.shape_type,
              dbid: polygon.id,
              option: "quartier",
              coords: polygon.coordinates,
              color: polygon.color || civColor || QuartierDefaultColor,
              text: polygon.text,
              popup: quartierPopup,
              tooltip: ``,
            });
          });
      }
    }
  }

  const json = { polygons: polygons, markers: markers };
  return json;
}

async function oldMarkersCivilisations(world) {
  const datas = await fetchCivilisationsPosts(world);
  let polygons = [];
  let markers = [];
  let popup, tooltip, icon;
  // console.log(datas);
  for (const one in datas) {
    let data = datas[one];
    // Polygons
    popup =
      '<a href="/rp/civilisation/' +
      data.civid +
      '" class="button is-TD-smoothwhite" style="height: 30px;">' +
      data.name +
      "</a>";
    tooltip = "";
    icon = "udbIcon";
    for (let polygon in data.polygons.villes) {
      let subdata = data.polygons.villes[polygon];
      polygons.push({
        type: subdata.shape,
        dbid: subdata.cartoid,
        option: "civ",
        authorisation: data.authorisation,
        coords: subdata.coords,
        color: subdata.color,
        text: subdata.text,
        icon: subdata.inactif ? yellowIcon : icon,
        popup: popup,
        tooltip: tooltip,
      });
    }
    for (let polygon in data.polygons.quartiers) {
      let subdata = data.polygons.quartiers[polygon];
      polygons.push({
        type: subdata.shape,
        dbid: subdata.cartoid,
        option: "quartier",
        authorisation: data.authorisation,
        coords: subdata.coords,
        color: subdata.color,
        text: subdata.text,
        icon: subdata.inactif ? yellowIcon : icon,
        popup: popup,
        tooltip: tooltip,
      });
    }

    // Villes
    for (let ville in data.villes) {
      let subdata = data.villes[ville];
      popup =
        '<a href="/rp/ville/' +
        subdata.villeid +
        '" class="button is-TD-smoothwhite" style="height: 30px;">' +
        subdata.name +
        "</a>";
      tooltip = '<b class="ultradarkblue">' + subdata.name + "</b>";
      if (subdata.parc == "1") {
        if (subdata.capitale == "1") {
          icon = redIcon;
        } else {
          icon = cyanIcon;
        }
      } else {
        if (subdata.capitale == "1") {
          icon = CapitaleIcon;
        } else {
          icon = CityIcon;
        }
      }
      if (data.inactif == "1") {
        icon = yellowIcon;
      }
      markers.push({
        type: "Markers",
        option: "civ",
        authorisation: data.authorisation,
        coords:
          "[" +
          parseInt(-1 * subdata.coord_z) +
          "," +
          parseInt(subdata.coord_x) +
          "]",
        icon: icon,
        popup: popup,
        tooltip: tooltip,
      });

      // Quartiers
      let q_subdata;
      for (let quartier in subdata.quartiers) {
        q_subdata = subdata.quartiers[quartier];
        tooltip = '<b class="ultradarkblue">' + q_subdata.name + "</b>";
        if (q_subdata.parc == "1") {
          icon = greenIcon;
        } else {
          icon = QuartierIcon;
        }
        if (data.inactif == "1") {
          icon = yellowIcon;
        }
        markers.push({
          type: "Markers",
          option: "quartier",
          authorisation: data.authorisation,
          coords:
            "[" +
            parseInt(-1 * q_subdata.coord_z) +
            "," +
            parseInt(q_subdata.coord_x) +
            "]",
          icon: icon,
          popup: popup,
          tooltip: tooltip,
        });
      }
    }
  }
  const json = { polygons: polygons, markers: markers };
  return json;
}
