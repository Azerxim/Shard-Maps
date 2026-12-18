/**
 * Coordonnées de la carte complète (index.html) et de l'éditeur (editor.html), en bas à gauche.
 */

// Coordonnées en bas à gauche : celles du curseur, ou du centre de la carte quand le curseur n'est pas dessus (et
// sur écran tactile) ; dans le Nether, l'équivalent à la surface (× 8). Un clic copie « x z ».
const CoordonneesControl = L.Control.extend({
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
    }).catch(() => { }); // copie refusée par le navigateur (permission) : rien à afficher
  },
});
