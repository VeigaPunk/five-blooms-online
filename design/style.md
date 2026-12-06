# Five Blooms — style

**Medium:** flat vector garden drawn like a 2006 Flash parlour game: solid fills, 3 px dark outlines (`#2b1d14`), one soft highlight per shape, no gradients except the sky and a vignette. Fixed 960×540 stage, letterboxed on a dark loam border, scaled crisply.

**Palette**
- Ground: lawn `#6fae4f` / `#5b9640` stripes, loam plots `#7a4a2a` with `#5a341c` rims, path gravel `#d9c49a`.
- Sky: late afternoon `#ffe7b3` → `#f7b977` at the horizon; Moon Garden host uses dusk `#2c3460` → `#6a5a9c`. Each table has its own light (`GARDEN_LIGHT` in `src/render.js`): Allotment Gate late afternoon, Kitchen Garden pale morning `#cfe9f0` → `#fff1cf`, Walled Garden golden hour `#ffd38f` → `#f0925a`, Glasshouse green diffused `#e8f5ea` → `#bfe2d3`, Moon Garden dusk. The distant hedge fades 18–25 % toward the horizon colour (aerial perspective) and the sun or moon carries a soft halo.
- Places: each table has one skyline behind the far bed and one prop on the lawn — shed, fence and five-bar gate (Allotment Gate); bean wigwams and cabbages (Kitchen Garden); brick wall, espalier pear and arched door (Walled Garden); glazing bars and potting staging (Glasshouse); lantern posts and toadstools (Moon Garden). Bed geometry and plot positions are the same at every table.
- Wood UI: panels `#f5e6c8` (parchment) with `#8a5a32` wooden frames, 4 px outline, inner bevel `#fff6df`.
- Brass tokens (coins): `#e0b040` with `#9a6a14` rim.
- Bloom colours (role: hero; brightest, most saturated things on screen): Poppy `#e2413b`, Marigold `#f08a24`, Buttercup `#f4cf2c`, Mint `#4cc38a`, Cornflower `#3f7fe0`, Violet `#8a4fd8`, Peony `#f27fb2`. Each bloom also carries a distinct petal **shape** (round, star, cup, bell, spike, fan, heart) so colour-blind players can read hands.
- Frost (signal: danger): ice `#dff4ff`, `#8fd0f0`, outline `#2d5d7a`.
- Text: ink `#2b1d14` on parchment; white with 4 px ink stroke on the lawn.

**Type:** chunky rounded display (system `"Trebuchet MS", "Verdana", sans-serif` bold) for call-outs, with a thick ink stroke and a 2 px drop shadow; body 15 px Verdana.

**Role contrast:** lawn and sky are mid-value and slightly desaturated; plots darker; blooms and the call-out banner are the brightest saturated elements; frost is the only cold colour in the scene. Light shafts, lantern glow and mist are low-alpha washes behind the beds and never outshine a bloom.

**Shadows:** one light per table. Plants cast a flat ink-free shadow pool on the soil away from the sun (or moon) and darken a small contact patch where the stem enters the plot; the pot pile and lawn props sit on the same kind of pool.

**Motion:** sprouting seeds wobble and swell on a breath curve (ease-in-out), bloom opening is a 180 ms petal pop with overshoot and 10–14 petal particles; call-outs drop in with a squash. A planted seed drops 34 px into its plot in 0.14 s and squashes on landing. Stakes fly from both purse chips onto a brass pile on the lawn; at settle the pile is dealt to the winner's chip and the HUD counts up as the last token lands. Light shafts breathe and dim while a late seed swells. Screen shake only on Four Alike, Five Alike and Frost. Reduced motion (system setting or `?fx=low`) removes shake, confetti, flying coins, drifting butterflies and fireflies, and freezes the shafts and mist.

**Hosts:** five original characters as chunky bust portraits in oval frames — Old Wren (flat cap, white whiskers), Mabel Thorn (headscarf, rosy cheeks), Captain Ferrow (tricorn, sea-coat), Lady Quill (feathered hat, pince-nez), The Night Warden (hooded, lantern, moon pin). Moods: idle, pleased, cross.
