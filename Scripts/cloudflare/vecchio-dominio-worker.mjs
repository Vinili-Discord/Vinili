/**
 * Vecchio dominio → nuovo: viniliecaffe.it e www.viniliecaffe.it rimandano a www.vinili.xyz,
 * stessa pagina e stessi parametri (301 permanente, così i motori di ricerca spostano tutto).
 * api.viniliecaffe.it e cdn.viniliecaffe.it NON passano di qui: restano serviti com'erano
 * per i link già sparsi su Discord e per le app non ancora aggiornate.
 */
const NUOVO = "www.vinili.xyz";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = NUOVO;
    url.port = "";
    /* segno per OldPwaNotice: senza questo la PWA nuova su vinili.xyz con start_url di transizione veniva scambiata per quella vecchia */
    url.searchParams.set("vc_legacy_pwa", "1");
    /* GET/HEAD: 301; il resto (form, POST) 308 per non perdere il corpo della richiesta */
    const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
    return new Response(null, {
      status,
      headers: {
        location: url.toString(),
        "cache-control": "public, max-age=86400",
      },
    });
  },
};
