# Skin Design JSON — actual supported fields (v0.2.0)

Create UTF-8 JSON. The generator uses the reference image **only through the assistant's visual interpretation into this JSON**; Pillow itself is not a multimodal model.

```json
{
  "name": "Indigo Techwear Girl",
  "model": "alex",
  "size": 64,
  "layer_mode": "double",
  "style": "modern_jp_anime_chibi",
  "palette": {
    "skin": "#F1C7BF", "skin_shadow": "#D5A3AB",
    "hair": "#423254", "hair_shadow": "#251D3C", "hair_highlight": "#77668E",
    "streak": "#53DFD1", "streak_shadow": "#329FAF",
    "eye_left": "#3CBFCA", "eye_right": "#AA81E5", "eye_light": "#E2F4F3",
    "eye_white": "#FFF9FA", "lash": "#332640", "blush": "#E8A5B4",
    "mouth": "#B7788E", "hairpin": "#F8D385",
    "top": "#29243C", "top_shadow": "#191729", "top_highlight": "#605178",
    "trim": "#67D3D1", "accent": "#AF86E9",
    "fabric_light": "#DEDAE6", "fabric_shadow": "#AAA3BF",
    "strap": "#29243C", "gold": "#E6BC7B",
    "pants": "#322D43", "pants_shadow": "#211B37",
    "shoes": "#171628", "shoes_highlight": "#6F6685"
  },
  "features": {
    "theme": "techwear", "hair_style": "long", "outfit": "jacket",
    "sleeves": "long", "expression": "cute", "hood": true
  },
  "art_constraints": {"color_budget": 36},
  "reference_interpretation": {"fixed_identity": ["indigo hair", "cyan streak", "heterochromia", "gold star clip"]}
}
```

## Switches that genuinely alter rendering

- `model`: `alex` (slim 3-texel arms) or `steve` (classic 4-texel arms); both use corresponding built-in UV JSON.
- `size`: 64, 128, 256, 512, 1024; native 64px layout and hard nearest-neighbor pixel shapes at higher sizes. For vanilla Java, deliver 64px regardless of HD request.
- `layer_mode`: `double` or `single`; anime visual anchors on the outer head layer require `double`.
- `style`: `modern_jp_anime_chibi` (alias `anime_chibi`) invokes the **anime painter**. Legacy `pixel_clean` invokes the original generic block painter.
- `features.theme` for anime: `techwear` (reference cyber streetwear), `shrine`, `gothic`, `pilot`, `alchemist`. Each has a distinct outfit construction and side/back details.
- `palette.eye_left`, `eye_right`, `streak`, `streak_shadow`, `hairpin`, `lash`, `blush`, `fabric_light`, `fabric_shadow`, `strap`, `gold`: **actively used** by the anime renderer. Remaining colors and the older palette are also supported.
- `art_constraints.color_budget`: integer between 12 and 128 (36 default) — **enforced** for anime renders after UV assembly. A custom face pack may legitimately raise the budget.
- `reference_interpretation`: documentation metadata for the assistant. The script does not extract data from it by itself; choose visible colors and features via the actual fields above.

## Existing legacy `pixel_clean` fields

`features.hair_style`: short/long/bob/curly/none. `features.outfit`: hoodie/jacket/coat/suit/armor/shirt. `features.sleeves`: long/short; `expression`: neutral/smile/happy/cute/serious; `eyewear`: none/glasses; `pants_style`: trousers/cargo; `shoes_style`: sneakers/boots; `pattern`: none/stripes/cross. These affect the legacy painter; anime mode currently prioritizes theme and palette, not all legacy fields.

## Special per-face artwork

When painter primitives cannot achieve a reference detail, provide PNGs under `--faces-dir` named exactly `{part}_{layer}_{face}.png`, e.g. `head_base_front.png`, `left_arm_outer_back.png`. Each is UV-local and nearest-neighbor resized to its correct rectangle. The canonical UV placement is never delegated to image generation. Base faces must be fully opaque; overlays may be transparent. Re-run structural validation after override, inspect sides/back and adapt the color budget if needed.

**Important:** The exported PNG contains skin data, not star hairpin geometry or complex modeled clothing. The hairpin and hair strands are only textures attached to ordinary head cuboids. Flat previews do not certify 3D visual seams or a faithful match to the full illustration.


## Reference-led premium renderer (v0.3)

`style: modern_jp_anime_chibi` now selects the UV-local baseline artist + the `premium_artist.py` overpainting layer. The premium painter remakes the 8x8 head's eye/hairstyle pixel clusters and adds semantic hair locks and themes on body/arms; no image-generation model guesses UV atlas coordinates.

At 128x128 and up, the head-front face receives an actual 16x16 local pixel-art treatment (with tiny highlights, refined eyes, and more fine fringe) before being packed into the original canonical atlas geometry. This is **not** nearest-neighbour upscaling of a 64x64 skin. High-resolution exports may require Bedrock-compatible workflows/modded Java; vanilla Java expects 64x64.

Do not promise that the result looks like polished AI character concept art; non-cuboidal hair geometry, free-hanging skirt folds, facial proportions and external 3D accessories are impossible in a player skin atlas alone. Real-world artistic quality needs a human/visual review pass in addition to structural tests.
