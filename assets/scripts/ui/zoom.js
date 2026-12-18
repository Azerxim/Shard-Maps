/**
 * Zoom de la carte complète (index.html, sous la règle) et de l'éditeur (editor.html, sous la date) : remplace celui
 * de Leaflet par des boutons au style de ceux de la navigation, à une place fixe.
 */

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
