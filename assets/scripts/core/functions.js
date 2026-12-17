// Popups de la carte plus larges que ceux de Leaflet (300 px au plus) : 440 px au plus, 260 px au moins, sans dépasser
// l'écran d'un téléphone (voir aussi .leaflet-popup-content dans minedmap.css). Chargé après Leaflet par toutes les pages.
if (typeof L !== "undefined" && L.Popup) {
  const largeurEcran = Math.max(200, (window.innerWidth || 480) - 64);
  L.Popup.mergeOptions({ maxWidth: Math.min(440, largeurEcran), minWidth: Math.min(260, largeurEcran) });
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
    ? ` <a href="${escapeHtml(lien)}" class="link link-secondary">Lire la suite</a>`
    : "";
  return `<p class="text-sm opacity-80 whitespace-normal break-words" style="max-width: 18rem;">${escapeHtml(extrait)}${suite}</p>`;
};

// Bloc HTML de l'introduction d'une ville (texte brut, 500 caractères au plus, saisi sur le site), entière, avec un lien
// vers la fiche pour lire la description complète
const introductionPopup = function (introduction, lien) {
  const texte = String(introduction ?? "").trim();
  if (!texte) return "";
  const suite = lien ? ` <a href="${escapeHtml(lien)}" class="link link-secondary">Lire la suite</a>` : "";
  return `<p class="text-sm opacity-80 whitespace-pre-line break-words" style="max-width: 18rem;">${escapeHtml(texte)}${suite}</p>`;
};

// Ajoute le code couleur de la zone en tête de sa popup
const withZoneColor = function (popup, color) {
  if (!color) return popup;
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
