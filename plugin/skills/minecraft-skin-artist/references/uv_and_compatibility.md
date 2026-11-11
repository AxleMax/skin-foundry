# Minecraft Skin UV specification & compatibility

Canonical source of truth for this skill: 64×64 UV JSON in `assets/`.

## 64x64 component origins

| Part | Box (w×h×d) Steve | Alex change | Base origin | Outer origin |
|---|---|---|---|---|
| Head | 8×8×8 | — | (0,0) | (32,0) |
| Body | 8×12×4 | — | (16,16) | (16,32) |
| Right arm | 4×12×4 | 3×12×4 | (40,16) | (40,32) |
| Left arm | 4×12×4 | 3×12×4 | (32,48) | (48,48) |
| Right leg | 4×12×4 | — | (0,16) | (0,32) |
| Left leg | 4×12×4 | — | (16,48) | (0,48) |

From an origin `(u,v)` and box dimensions `(w,h,d)`, compute these six rects `[x,y,width,height]`:

```
top    [u+d,       v,   w,d]
bottom [u+d+w,     v,   w,d]
left   [u,       v+d,   d,h]
front  [u+d,     v+d,   w,h]
right  [u+d+w,   v+d,   d,h]
back   [u+2*d+w, v+d,   w,h]
```

The values are literal atlas-local names consistent with skinview3d's cuboid UV convention. Their directional meaning is also a model-orientation convention, so custom face art must be inspected on a 3D model to ensure the intended left/right/top/bottom direction.

For each supported target atlas `size`, multiply **every** rect component by `size / 64`. For Alex, narrower arm rectangles shift some face x locations left within the fixed atlas; do not simply crop Steve arms by one column across the board.

**Unused regions:** must be transparent. **Base faces:** fully opaque. **Overlay faces:** transparent or semi-transparent are allowed. On Steve the two layers occupy 3,264 UV texels; on Alex they occupy 3,136 UV texels. The distinction is validated by the unit tests.

## Native import support

- **Java vanilla:** use `64x64` PNG; imported model chosen as Classic or Slim, not encoded in PNG. (Legacy `64x32` is not a target for this skill.)
- **Bedrock:** some environments accept `128x128` as well as `64x64`; check the edition/platform/import UI.
- **256/512/1024:** specialized formats, skin editors, modded/third-party clients may support these. No broad native-import guarantee. Ship `64x64` fallback.

## Source verification / references

- Minecraft Wiki — skins, transparency and supported resolutions: https://minecraft.wiki/w/Skin
- skinview3d player cuboid UV implementation: https://github.com/bs-community/skinview3d/blob/master/src/model.ts
- Helpful independent UV table: https://foxynotail.com/skin-packs/guides/skin-sizes

These links are for maintainers only; user does not need to supply or download UV images.
