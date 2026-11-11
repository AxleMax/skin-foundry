---
name: minecraft-skin-artist
description: 从文字或可选角色参考图生成真正可导入的 Minecraft Steve/Alex 64×64 皮肤 PNG，包括现代日系二次元萌系、五套主题变装、内置 UV 双层装配、正反预览和自动校验。用户不需上传 UV 模板。
---

# Minecraft Skin Artist (v0.3.0 reference-led pixel design)

## The deliverable MUST be an actual skin, never a concept render

Create **native Minecraft 64×64 RGBA skin atlases**, not a collage, mockup, portrait, AI-generated screenshot, or image labeled "skin". An image concept can be a *supplement* only after at least one real atlas was created, validated, and linked. **Do not call general image generation to substitute for skin-atlas generation.** Canonical Steve/Alex UV mappings are bundled in `assets/` and assembled by `scripts/uv_mapper.py`. Never request a UV template from the user.

The user may provide a **character reference**, not a UV map. Inspect their image directly, extract the visible non-sensitive character traits into a UTF-8 design JSON, and describe uncertain back/side details as invented coherent designs rather than facts. Neither the reference image nor its personal contents should be repackaged into the plugin or output ZIP.

### Default model and preferred aesthetic

- General-purpose unspecified skin: `model=steve`, `size=64`, `layer_mode=double`, `style=pixel_clean` (legacy renderer).
- If the request or reference depicts anime / Japanese cartoon style (especially a young-looking stylized heroine): **set** `style=modern_jp_anime_chibi`, `model=alex` unless the user asked for classic Steve, `size=64`, `layer_mode=double`. This style activates `scripts/anime_artist.py` **plus `scripts/premium_artist.py`**, with hand-authored anime face, hair overlay and garment refinements; it is not merely metadata.
- For the reference image of a dark-indigo-haired techwear heroine: choose `theme=techwear`, pair cyan/lavender heterochromatic irises, turquoise hair streak, gold star hairpin, complex bangs, creamy oversized technical jacket, dark undershirt with minimal cat badge, crossbody bag, utility pants and smartwatch. Reference-visible features take priority over these examples.
- For five alternate outfits of one character, reuse **the same identity palette keys** and change `features.theme` and clothing material palette only: `shrine`, `techwear`, `gothic`, `pilot`, `alchemist`. Do not mutate the person's canonical face for each outfit.
- 64×64 is vanilla Java-ready. Alex/Steve model selection is an import-time choice and not encoded in the PNG. HD outputs are optional supplementary formats; **always output 64×64 fallback** if size >64. Do not promise Java vanilla accepts 128/256/512/1024.

## Executable pipeline (mandatory)

1. **Observe and interpret** the user text and/or reference image. Preserve distinctive eye color(s), bang pattern, hair hue, hair streak, accessories, garment silhouette and visual mood. Never silently reuse old-style generic face templates for anime images.
2. **Write a semantic JSON design** following `references/design_schema.md`. For anime skin choose `style=modern_jp_anime_chibi`, `features.theme` among the five themes, the `palette.eye_left`, `palette.eye_right`, `palette.streak`, `palette.hairpin`, and coherent garment colors. Use `examples/anime_neon_hacker.json` as a working reference. The style is a real code switch; do not merely write prose like "kawaii" while leaving `pixel_clean` selected.
3. **Run the actual generator:** from the skill root:

   ```bash
   python scripts/skin_generator.py \
     --design /path/to/character.json \
     --out /path/to/character_64.png \
     --preview /path/to/character_preview.png
   ```

   The script runs `anime_artist.py` followed by `premium_artist.py` for anime style, renders UV-local texel art on each face, assembles all faces through the bundled `uv_mapper.py`, saves an RGBA image, and performs structural validation. Do not use AI image generation as the resulting `character_64.png`.
4. **Structural validation (required):**

   ```bash
   python scripts/skin_validator.py /path/to/character_64.png --model alex
   ```

   The output must be a valid 64×64 RGBA PNG, all base faces fully opaque, unused atlas pixels fully transparent and overlays in the correct UV regions. No failed files should be delivered.
5. **Anime style validation (required for anime):**

   ```bash
   python scripts/style_validator.py /path/to/character_64.png \
     --design /path/to/character.json --model alex
   ```

   Verify palette size (default maximum 36 colors, override via `art_constraints.color_budget` 12–128), distinct eyes and fixed cyan hair streak and star pin. This is structural/aesthetic-rule lint only, **not proof of beauty, 3D seams, or reference likeness**. For user-created `--faces-dir` art, explicit anchor pixel checks are bypassed because face overrides may intentionally use different arrangements.
6. **Review the real texture**, inspect `--preview` output and enlarged front/back pixel views, compare against the reference image. Re-render after fixes. Previews must be composited **from actual UV PNGs**, never hallucinated illustrations. A 2D front/back preview is *not* a 3D skin render. Inspect in a true 3D skin viewer where available.
7. **Deliver clickable artifact files:** skin PNG(s), optional front/back preview and design JSON. When generating multiple variants, package the exact validated PNGs plus JSONs into a ZIP and clearly identify which files can be imported into Java. State Alex (Slim) or Steve (Classic) and any limits.

## Pixel art and anti-noise rules for modern anime

- Render face at native 8×8 texel resolution and **design, don't downsample an illustration**. Use a soft, simple mouth; upper-lash outline, contrasting cyan/lavender irises, minimal blush; don't surround the full face with dark outlines.
- Use asymmetric jagged bangs with 3-value indigo grouping and layered overlay hair. Place turquoise streak within a defined hair cluster; use a small crisp star on the top of the outer head face. Never use a simple one-color square helmet fringe.
- Assign a meaningful material to every block: cloth, dark undershirt, seam, metal, bag, ribbon or skin. Prohibit random checkerboard dithering, loose single pixels added for texture, and broad repetitive horizontal banding. Color ramps should be separated into light, base, shadow; color budget ~24–36 distinct painted RGBs for the bundled anime examples.
- Prioritize readable garment structure over decoration. Theme-specific collar/obi/hem/utility strap/belt/sleeve shapes should survive in a flat front/back read. Preserve identity anchors even when the outfit changes.
- Do not add literal outside geometry (free-floating hair, wings, giant bows); standard player skins are cuboid textures. Use overlay textures for perceived depth without claiming true added mesh.
- Treat visual resemblance to a complex anime illustration as **a constrained interpretation** given 8×8 face pixels, not pixel-perfect reproduction.

## Files and extension points

- `assets/uv_{steve,alex}_64.json`: canonical UV atlas local face rectangles, not user-supplied reference images.
- `scripts/skin_generator.py`: CLI, skin assembly, legacy and anime style switch, JSON colors.
- `scripts/anime_artist.py`: base deterministic modern-JP anime artist.
- `scripts/premium_artist.py`: reference-led 8x8 face redesign, long side-lock hair overlay, refined outfit shapes, 16x16 hand-authored HD face for 128px+; operates *only* on local UV faces and never guesses atlas coordinates.
- `scripts/style_validator.py`: color-budget + reference identity-anchors checks for anime skins.
- `scripts/skin_validator.py`: alpha, UV validity, resolution and transparency.
- `scripts/skin_preview.py`: flat two-sided preview and atlas zoom; diagnostic only.
- `scripts/uv_mapper.py`: immutable UV assembly, second layer, Alex/Steve semantics.
- `references/design_schema.md`: actual supported JSON fields and palette keys.
- `references/uv_and_compatibility.md`: UV data model and edition caveats.
- `examples/anime_*.json`: reproducible presets that exercise the new painter.
- `tests/test_skin.py`: deterministic UV and anime-regression tests.

A single specific custom texture face can be swapped by `--faces-dir` with `{part}_{layer}_{face}.png`, e.g. `head_base_front.png`. The generator will never let the image model infer 64×64 atlas coordinates; face assets are UV-local and pasted by the canonical mapping.

## Aesthetic calibration / visual parity (v0.3.0)

**The glossy five-character concept board is an *aspirational art direction*, not a valid Java skin.** It depicts curved/layered hair meshes, loose coat geometry, skirts, bows and much denser face pixels than a plain vanilla Minecraft cuboid skin contains. A 64x64 texture cannot reproduce those structures exactly. Never claim pixel-perfect visual parity, photoreal hair, custom geometry, or equivalence to the concept just because an atlas validates.

**For every anime reference task, prepare two targets when aesthetic accuracy matters:**

1. **64x64 / Java baseline**: exact canonical UV, each face at its native resolution, usable in vanilla Java with model selected as Alex (Slim) or Steve (Classic) at upload. It will have simplified but deliberate face and clothing clusters.
2. **128x128 / HD visual comparison**: same real UV atlas, but a *genuinely hand-authored 16x16 head face* via `premium_artist.hd_head` (not a 2x scaled image). This is a high-detail exploration only; vanilla Java ordinarily **does not accept it**. Supply 64x64 for actual gameplay, clarify target platform/mod compatibility before claiming import success.

**Visual inspection MUST include**: enlarged composite front/back, zoomed face and torso, and (when possible) a real 3D skin viewer. Inspect that (a) eyes read cyan / lavender without oversized square outlines, (b) asymmetrical fringe / turquoise streak / small star clip remain legible, (c) the jacket collar / sleeve hierarchy is present and cat/strap geometry has meaning, (d) the base alpha and overlay are valid, (e) at actual game scale the figure remains recognizable. **Avoid delivering five similar basic square dolls labeled as anime without candidly stating the remaining gap.** A concept render is an illustration, not proof of a working skin.

If the user specifically asks for closer parity than an 8x8 face can support, explain the trade-off between strictly vanilla 64px textures, 128px HD/Bedrock/mod-specific paths, or an entirely custom 3D model/resource pack. Never fake that geometry in a UV skin. Prefer comparing a real PNG to the conceptual reference over producing a more beautiful concept mockup.
