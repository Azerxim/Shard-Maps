// Popups de la carte plus larges que ceux de Leaflet (300 px au plus) : 440 px au plus, 260 px au moins, sans dépasser
// l'écran d'un téléphone (voir aussi .leaflet-popup-content dans minedmap.css). Chargé après Leaflet par toutes les pages.
if (typeof L !== "undefined" && L.Popup) {
  const largeurEcran = Math.max(200, (window.innerWidth || 480) - 64);
  // Recadrage à l'ouverture : la popup reste à l'écart de la recherche et des boutons (en haut), et du bandeau du bas
  L.Popup.mergeOptions({
    maxWidth: Math.min(440, largeurEcran),
    minWidth: Math.min(260, largeurEcran),
    autoPanPaddingTopLeft: L.point(12, 112),
    autoPanPaddingBottomRight: L.point(12, 72),
  });
}

const parsePathName = function () {
  const pathname = window.location.pathname.split("/").pop();
  const args = { data: "tetrago", file: "", option: "" };

  if (pathname) {
    const parts = pathname.split("-");

    for (const part of parts) {
      let key;
      switch (part) {
        case "embed":
        case "embedfull":
        case "locate":
        case "editor":
          key = "file";
          break;

        case "civilisations":
        case "commerces":
        case "alliances":
        case "religions":
        case "guerres":
        case "unifier":
          key = "option";
          break;

        default:
          key = "data";
          break;
      }
      args[key] = part;
    }
  }
  return args;
};

const parseSearch = function () {
  const args = {};

  if (window.location.search) {
    const parts = window.location.search.substring(1).split("&");

    for (const part of parts) {
      const key_value = part.split("=");
      const key = key_value[0],
        value = key_value.slice(1).join("=");

      args[key] = value;
    }
  }

  return args;
};

// Échappe le texte saisi par les utilisateurs avant de l'insérer dans du HTML
// (popups / tooltips Leaflet).
const escapeHtml = function (value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

// Description Markdown d'une fiche (civilisation, ville, quartier : la même que sur sa page du site) → texte brut
// raccourci pour une popup. Les images, la mise en forme et les adresses des liens sont retirées.
const descriptionExtrait = function (markdown, max = 280) {
  const texte = String(markdown ?? "")
    .replace(/<[^>]*>/g, " ") // balises HTML
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // liens : leur texte seul
    .replace(/^\s{0,3}(#{1,6}|>+|[-*+]|\d+[.)])\s+/gm, "") // titres, citations, listes
    .replace(/^\s*([-*_]\s*){3,}$/gm, " ") // séparateurs
    .replace(/(\*\*|__|\*|_|~~|`+)/g, "") // gras, italique, barré, code
    .replace(/\s+/g, " ")
    .trim();
  if (texte.length <= max) return texte;
  const coupe = texte.slice(0, max);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > max * 0.6 ? coupe.slice(0, espace) : coupe).replace(/[\s.,;:!?-]+$/, "")}…`;
};

// Bloc HTML de la description d'une fiche dans une popup (vide sans description), avec un lien vers la fiche
// quand le texte a été raccourci
const descriptionPopup = function (markdown, lien) {
  const extrait = descriptionExtrait(markdown);
  if (!extrait) return "";
  const suite = extrait.endsWith("…") && lien
    ? ` <a href="${escapeHtml(lien)}" class="fiche-lien">Lire la suite</a>`
    : "";
  return `<p class="fiche-texte">${escapeHtml(extrait)}${suite}</p>`;
};

// Bloc HTML de l'introduction d'une ville (texte brut, 500 caractères au plus, saisi sur le site), entière, avec un lien
// vers la fiche pour lire la description complète
const introductionPopup = function (introduction, lien) {
  const texte = String(introduction ?? "").trim();
  if (!texte) return "";
  const suite = lien ? ` <a href="${escapeHtml(lien)}" class="fiche-lien">Lire la suite</a>` : "";
  return `<p class="fiche-texte" style="white-space: pre-line;">${escapeHtml(texte)}${suite}</p>`;
};

// ===== Popups « fiche » =====
// Une seule mise en page pour toutes les couches (styles : .fiche dans minedmap.css) : en-tête teinté de la couleur
// de l'entité (civilisation, religion, guerre…) avec son icône, un surtitre et le nom ; des pastilles pour les faits
// (habitants, soldats, religion…) ; le texte ; un pied (coordonnées copiables, mention) ; une action principale en or,
// les autres en retrait. Le texte des pastilles, titres et actions est échappé ici ; `contenu` et `pied` sont du HTML
// déjà échappé par l'appelant.

// Encre lisible sur une couleur de fond (#rgb ou #rrggbb) : foncée sur les teintes claires, blanche sinon
const encreSur = function (couleur) {
  const hex = String(couleur || "").replace("#", "");
  const plein = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  if (!/^[0-9a-f]{6}$/i.test(plein)) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(plein.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#17131f" : "#ffffff";
};

// Couleur sûre pour un attribut style (#hex seulement), sinon celle de repli
const ficheCouleur = function (couleur, repli = "#6b7280") {
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(couleur || "").trim()) ? String(couleur).trim() : repli;
};

// Icône choisie sur le site pour une civilisation ou une religion (« fa-crown », « fa-solid fa-crown »), sinon le repli
const ficheIcone = function (icone, repli) {
  const valeur = String(icone || "").trim();
  if (!/^(fa-[a-z0-9-]+\s*)+$/.test(valeur)) return repli;
  return /fa-(solid|regular|brands)\b/.test(valeur) ? valeur : `fa-solid ${valeur}`;
};

const ficheNombre = (n) => Number(n).toLocaleString("fr-FR");

// Pastille : { valeur (nombre en gras), texte, icone (classes Font Awesome), point (couleur d'une pastille ronde), titre }
const fichePastille = function ({ valeur = null, texte = "", icone = "", point = "", titre = "" }) {
  const rond = point ? `<span class="fiche-point" style="background-color: ${ficheCouleur(point)};"></span>` : "";
  const ico = icone ? `<i class="${escapeHtml(icone)}" aria-hidden="true"></i>` : "";
  const nombre = valeur !== null && valeur !== undefined ? `<b>${escapeHtml(typeof valeur === "number" ? ficheNombre(valeur) : valeur)}</b> ` : "";
  return `<span class="fiche-pastille"${titre ? ` title="${escapeHtml(titre)}"` : ""}>${rond}${ico}<span>${nombre}${escapeHtml(texte)}</span></span>`;
};

// Ligne d'une liste (camps, religions, boutiques…) : point de couleur, libellé (lien facultatif), mention à droite
const ficheLigne = function ({ point = "", texte = "", lien = "", fin = "" }) {
  const rond = point ? `<span class="fiche-point" style="background-color: ${ficheCouleur(point)};"></span>` : "";
  const libelle = lien ? `<a href="${escapeHtml(lien)}" class="fiche-lien-discret">${escapeHtml(texte)}</a>` : `<span>${escapeHtml(texte)}</span>`;
  return `<div class="fiche-ligne">${rond}${libelle}${fin ? `<span class="fiche-ligne-fin">${escapeHtml(fin)}</span>` : ""}</div>`;
};

// Coordonnées en blocs (x, z), copiées d'un clic (écouteur plus bas)
const ficheCoordonnees = function (x, z) {
  if (x === null || x === undefined || z === null || z === undefined) return "";
  const texte = `X ${Math.round(x)} · Z ${Math.round(z)}`;
  return `<button type="button" class="fiche-coords" data-copier="${Math.round(x)} ${Math.round(z)}" title="Copier les coordonnées">${escapeHtml(texte.replace(/-/g, "−"))} <i class="fa-regular fa-copy" aria-hidden="true"></i></button>`;
};

// actions : [{ texte, lien, principal }] ; la première principale est en or, les autres en retrait
const fichePopup = function ({ couleur, icone = "fa-solid fa-location-dot", surtitre = "", titre = "", lien = "", pastilles = [], contenu = "", pied = "", actions = [] }) {
  const teinte = ficheCouleur(couleur);
  const nom = lien
    ? `<a href="${escapeHtml(lien)}" class="fiche-titre">${escapeHtml(titre)}</a>`
    : `<span class="fiche-titre">${escapeHtml(titre)}</span>`;
  const faits = pastilles.filter(Boolean);
  const boutons = actions.filter(Boolean).map((action) =>
    `<a href="${escapeHtml(action.lien)}" class="fiche-bouton${action.principal ? " fiche-bouton-principal" : ""}">${escapeHtml(action.texte)}${action.principal ? ' <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>' : ""}</a>`).join("");
  return `
    <div class="fiche" style="--fiche-couleur: ${teinte}; --fiche-encre: ${encreSur(teinte)};">
      <div class="fiche-tete">
        <span class="fiche-icone"><i class="${escapeHtml(icone)}" aria-hidden="true"></i></span>
        <div class="fiche-titres">
          ${surtitre ? `<span class="fiche-surtitre">${escapeHtml(surtitre)}</span>` : ""}
          ${nom}
        </div>
      </div>
      <div class="fiche-corps">
        ${faits.length ? `<div class="fiche-pastilles">${faits.join("")}</div>` : ""}
        ${contenu}
        ${pied ? `<div class="fiche-pied">${pied}</div>` : ""}
        ${boutons ? `<div class="fiche-actions">${boutons}</div>` : ""}
      </div>
    </div>`;
};

// Copie des coordonnées d'une fiche. En capture : Leaflet arrête la propagation des clics dans ses popups.
document.addEventListener("click", (event) => {
  const bouton = event.target.closest && event.target.closest("[data-copier]");
  if (!bouton || !navigator.clipboard) return;
  navigator.clipboard.writeText(bouton.dataset.copier).then(() => {
    bouton.classList.add("fiche-copie");
    bouton.setAttribute("title", "Coordonnées copiées");
    setTimeout(() => {
      bouton.classList.remove("fiche-copie");
      bouton.setAttribute("title", "Copier les coordonnées");
    }, 1500);
  }).catch(() => { });
}, true);

// Ajoute le code couleur de la zone en tête de sa popup. Une fiche porte déjà sa couleur dans son en-tête : elle
// reste telle quelle.
const withZoneColor = function (popup, color) {
  if (!color || String(popup ?? "").includes('class="fiche"')) return popup;
  const safeColor = escapeHtml(color);
  return `
    <div class="flex flex-col gap-2">
      <div class="flex flex-row items-center gap-2">
        <span>Couleur:</span>
        <span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(127, 127, 127, 0.6); background-color: ${safeColor};"></span>
        <code style="user-select: all;">${safeColor}</code>
      </div>
      ${popup ?? ""}
    </div>`;
};

function logEvent(e) {
  console.log(e);
}

document.addEventListener("DOMContentLoaded", () => {
  const $button = Array.prototype.slice.call(
    document.querySelectorAll(".button-apparition"),
    0
  );

  if ($button.length > 0) {
    $button.forEach((el) => {
      el.addEventListener("click", () => {
        const target = el.dataset.target;
        const $targets = document.getElementsByClassName(target);

        Array.from($targets).forEach(($target) => {
          if ($target.style.display == "none") {
            $target.style.display = "flex";
          } else {
            $target.style.display = "none";
          }
        });
      });
    });
  }
});
