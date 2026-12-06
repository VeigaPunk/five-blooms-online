// Shared stage geometry (lead-owned, frozen contract). All values are logical stage pixels on the 960x540 stage.
export const STAGE = { W: 960, H: 540 };

// Table screen. Side 'b' (host / right player) plants on the upper bed, side 'a' (you / left player) on the lower bed.
export const SLOT_X = [300, 390, 480, 570, 660];          // plot centre x for slots 0..4
export const BED_Y = { a: 470, b: 232 };                    // ground line y of each bed (plot ellipse centre)
export const PLOT = { rx: 38, ry: 13 };                     // plot ellipse radii
export const BLOOM_RISE = 104;                              // bloom head centre sits this far above the ground line when fully grown
export const BLOOM_R = 30;                                  // bloom head radius when fully open
export const PORTRAIT = { a: { x: 34, y: 300, w: 176, h: 176 }, b: { x: 34, y: 58, w: 176, h: 176 } };
export const PANEL_X = 724;                                 // DOM call-out panels live right of this x
export const HUD_H = 44;                                    // DOM HUD strip height at the top

// Host row screen: five booths, portrait boxes centred on these x values.
export const BOOTH_X = [112, 296, 480, 664, 848];
export const BOOTH_PORTRAIT = { w: 150, h: 150, y: 92 };

export const bloomPoint = (side, slot) => ({ x: SLOT_X[slot], y: BED_Y[side] - BLOOM_RISE });
