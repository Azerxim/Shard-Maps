/**
 * Vue « Unifier » ({dimension}-unifier) : civilisations et commerces sur une même carte, avec une légende.
 * Les guerres n'y figurent pas : elles ont leur propre vue ({dimension}-guerres).
 *
 * Chaque thème reprend son calque (layers/civilisations.js, commerces.js) et devient un calque Leaflet
 * qu'on affiche ou masque dans le sélecteur de calques ; les thèmes masqués sont gardés dans l'adresse (&masques=…),
 * pour partager une vue.
 * Un thème dont le chargement échoue est signalé dans la console et n'empêche pas les autres de s'afficher.
 * Sélecteur et légende sont ajoutés par pages/map.js (ui/legende.js) ; les cartes intégrées réunissent les thèmes.
 */

const THEMES_UNIFIES = [
  { cle: "civilisations", titre: "Civilisations", icone: "fa-solid fa-city", charger: (world) => MarkersCivilisations(world) },
  { cle: "commerces", titre: "Commerces", icone: "fa-solid fa-shop", charger: (world) => MarkersCommerces(world) },
];

// [{ cle, titre, icone, json }] dans l'ordre des thèmes (les frontières d'abord, les commerces par-dessus)
async function MarkersUnifier(world) {
  const resultats = await Promise.allSettled(THEMES_UNIFIES.map((theme) => theme.charger(world)));
  return THEMES_UNIFIES.map((theme, i) => {
    if (resultats[i].status === "rejected") {
      console.error(`Vue unifiée : calque ${theme.titre} indisponible`, resultats[i].reason);
      return { ...theme, json: { polygons: [], markers: [] } };
    }
    return { ...theme, json: resultats[i].value || { polygons: [], markers: [] } };
  });
}
