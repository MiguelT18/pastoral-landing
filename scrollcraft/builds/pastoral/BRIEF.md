# BRIEF · Pastoral Universitaria UAJMS

Partially interviewed. The user answered four questions; everything else is **authored under explicit creative delegation** ("sé lo más creativo que puedas"). Source: `docs/MANUAL.md`.

## User answers (verbatim choices)
- Visual direction: **"Luz de capilla"**: warm nocturne, stained glass, candles, dust in the air.
- Structure: **"Un mundo continuo"**: a single 3D scene the camera travels through.
- Missing data: **"Placeholders visibles"**, centralised in `src/data/pu.ts`.
- 3D: **"Procedurales en código"**, built in three.js, nothing downloaded.

## Authored decisions
1. Vibe: solemn, warm, young, hospitable. References: candlelit nocturnal painting, Franciscan rose windows, the Cántico de las Criaturas.
2. Journey: Umbral → Nave → Pilares → Vitral → Altar → Cántico → Tarija.
3. Energy: calm opening, a sober build through the pillars, the vitral explodes, the altar returns to quiet, Cántico opens out, the close sits warm.
4. Feeling: see the curve.
5. What nobody else does: a stained glass window that assembles itself while you scroll, with your cursor as the sun shining through it.
6. Range: premium editorial with warm intimacy, not minimal.
7. One unbroken world (the user's choice).
8. Assets: none, so the world is procedural.

## Feeling curve
| Stop | Emotion | Cause on screen |
|---|---|---|
| Umbral | curiosity | open door, golden light spilling out, coloured shards visible inside |
| Nave | calm, recollection | pews, dust in the light, hanging lamps |
| Pilares | firmness (sober) | four columns light up one after another |
| **Vitral** | **wonder (PEAK)** | the shards fly into place; the light follows the cursor |
| Altar | closeness | candles light one by one; the Tau catches the light |
| Cántico | gratitude, openness | leaving through the skylight into the dawn sky |
| Tarija | belonging, invitation | the network draws itself over the city; the lantern sits beside the CTA |

## Peak
"There's a site where the stained glass window builds itself as you scroll down, and you move the light through it." Stop 4, with the most scroll room (3.0 of 13.3).

## It's the site where…
…you walk into the oratory at night and light the window yourself.

## Authored silence
The camera transits between stops (the final ~35% of each one) carry no copy. That is deliberate silence, not dead scroll.

## Deviations from the skill
- The continuous world runs in real-time WebGL, not as worldflight video legs, so the engine `scrollcraft.js` is not used. Its rules still hold: one fixed stage, one spacer, a fixed copy layer, and a map nav.
- Act-sequence: 7 waypoints at 14.3 vh. This avoids the 13.6–13.8 vh band.
