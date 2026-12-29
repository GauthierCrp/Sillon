/* Sillon — applique le thème mémorisé avant l'affichage (évite le « flash » violet). Chargé sans defer dans <head>. */
(function () {
  try {
    var t = localStorage.getItem('sillon.theme');
    if (t && /^[a-z]+$/.test(t)) document.documentElement.dataset.theme = t;
  } catch (e) { /* stockage indisponible */ }
})();
