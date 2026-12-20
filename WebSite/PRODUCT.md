# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Giocatori del server Minecraft Vinili e membri Discord Vinili che vogliono rank permanenti (Donator / VIP / VIP+) o Battlepass Premium, con vantaggi anche su Discord.

## Product Purpose

Store ufficiale del server Minecraft Vinili (`store.vinili.xyz` / `shop.vinili.xyz` / `/store/`): vendere pacchetti permanenti e battlepass, mostrando bonus in-game, kit periodici e perk Discord. Gli host store/shop servono anche il sito completo come www.

## Positioning

Store community Vinili (non marketplace generico): pacchetti permanenti, stack Discord + Minecraft, tono della community italiana Vinili.

## Capabilities

- Confrontare Donator (€6.99), VIP (€11.99), VIP+ (€19.99)
- Vedere Battlepass Premium (€3.99)
- Capire che i pacchetti sono permanenti e includono vantaggi Discord
- Avviare l’acquisto (CTA)

## Constraints

- Stack: Next.js static export sul progetto Cloudflare Pages esistente (`viniliecaffe-sito`)
- Host: `store.vinili.xyz` / `shop.vinili.xyz` → stessa app del www; store Minecraft su `/store/`
- Brand/token Vinili esistenti (espresso / caramel / ember, Inter + Cormorant)
- [assumption] Nessun URL Tebex/Stripe fornito: CTA acquisto → Discord (`discord.gg/vinili`) finché non c’è checkout esterno
- [assumption] IP server / join non forniti: non inventarli in pagina
- [assumption] Battlepass Premium: prezzo e nome solo; dettagli stagione non forniti → blocco dedicato senza inventare reward

## Terminology

- Pacchetti: Donator, VIP, VIP+
- Battlepass Premium
- Kit periodico (ogni N giorni)
- Vantaggi Discord (scontati / inclusivi del rank)

## Brand

Vinili — community Discord + sito www.vinili.xyz; store Minecraft come superficie ufficiale collegata.

## Accessibility

Web: contrasto leggibile su dark, focus tastiera, `prefers-reduced-motion` rispettato.

## Open Questions

- URL checkout reale (Tebex / altro) per bottone Acquista
- IP / porta server Minecraft da mostrare in hero
- Contenuti reward Battlepass Premium
