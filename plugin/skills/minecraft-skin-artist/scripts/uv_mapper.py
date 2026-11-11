#!/usr/bin/env python3
"""Read canonical Minecraft 64x64 skin UV atlases, scale, and place face artwork.

Source of truth: assets/uv_{steve,alex}_64.json. All rectangle ends exclusive.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Iterator
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets'
PARTS = ('head', 'body', 'right_arm', 'left_arm', 'right_leg', 'left_leg')
LAYERS = ('base', 'outer')
FACES = ('top', 'bottom', 'left', 'front', 'right', 'back')


def check_size(size: int) -> int:
    size = int(size)
    if size < 64 or size > 1024 or size & (size - 1):
        raise ValueError('size must be one of 64, 128, 256, 512, 1024')
    return size


def load_uv(model: str = 'steve') -> dict:
    model = model.lower()
    if model not in ('steve', 'alex'):
        raise ValueError('model must be steve or alex')
    with (ASSETS / f'uv_{model}_64.json').open(encoding='utf-8') as f:
        return json.load(f)


def iter_faces(uv: dict, layer: str | None = None) -> Iterator[tuple[str, str, str, tuple[int,int,int,int]]]:
    for part in PARTS:
        for ly in LAYERS:
            if layer is not None and ly != layer:
                continue
            for face in FACES:
                yield part, ly, face, tuple(uv['parts'][part][ly]['faces'][face])


def scaled_rect(rect: tuple[int,int,int,int], size: int) -> tuple[int,int,int,int]:
    scale = check_size(size) // 64
    x,y,w,h = rect
    return (x*scale, y*scale, w*scale, h*scale)


def face_rect(uv: dict, part: str, layer: str, face: str, size: int = 64) -> tuple[int,int,int,int]:
    return scaled_rect(uv['parts'][part][layer]['faces'][face], size)


def region_mask(uv: dict, size: int = 64, layer: str | None = None) -> Image.Image:
    size = check_size(size)
    mask = Image.new('L', (size,size), 0)
    px = mask.load()
    for _,ly,_,r in iter_faces(uv, layer):
        x,y,w,h = scaled_rect(r,size)
        for yy in range(y, y+h):
            for xx in range(x, x+w):
                if px[xx,yy] and layer is None:
                    raise ValueError(f'UV overlap at ({xx},{yy}) on {ly}')
                px[xx,yy] = 255
    return mask


def paste_face(atlas: Image.Image, face_image: Image.Image, uv: dict,
               part: str, layer: str, face: str) -> None:
    if atlas.width != atlas.height:
        raise ValueError('atlas must be square')
    x,y,w,h = face_rect(uv,part,layer,face,atlas.width)
    tile = face_image.convert('RGBA')
    if tile.size != (w,h):
        # Nearest neighbour protects pixel-art clarity, including HD atlases.
        tile = tile.resize((w,h), Image.Resampling.NEAREST)
    atlas.paste(tile,(x,y))


def apply_face_pack(atlas: Image.Image, uv: dict, folder: Path) -> list[str]:
    """Override generated faces using PNGs named head_base_front.png etc.

    Files may be 1x or target-size tiles; scaled with nearest neighbour. Opaque
    base faces and transparency are verified later by skin_validator.
    """
    used=[]
    for part,ly,face,_ in iter_faces(uv):
        path=folder / f'{part}_{ly}_{face}.png'
        if path.exists():
            with Image.open(path) as im:
                paste_face(atlas,im,uv,part,ly,face)
            used.append(path.name)
    return used


def make_uv_def(model: str) -> dict:
    """Only for building packaged UV JSON from known vanilla cuboid origins."""
    arm_width = 4 if model == 'steve' else 3
    locations={
        'head': ((8,8,8),(0,0),(32,0)),
        'body': ((8,12,4),(16,16),(16,32)),
        'right_arm': ((arm_width,12,4),(40,16),(40,32)),
        'left_arm': ((arm_width,12,4),(32,48),(48,48)),
        'right_leg': ((4,12,4),(0,16),(0,32)),
        'left_leg': ((4,12,4),(16,48),(0,48)),
    }
    layout={'format':'Minecraft 64x64 modern skin', 'model':model,
            'canvas_size':64, 'coordinate_system':'origin top-left; [x,y,w,h], exclusive end',
            'parts':{}}
    for part,(dims,base,outer) in locations.items():
        w,h,d=dims
        def rectangles(u:int,v:int)->dict:
            return {
                'top': [u+d,v,w,d],
                'bottom':[u+d+w,v,w,d],
                'left':[u,v+d,d,h],
                'front':[u+d,v+d,w,h],
                'right':[u+d+w,v+d,d,h],
                'back':[u+2*d+w,v+d,w,h],
            }
        layout['parts'][part]={
            'dimensions':[w,h,d],
            'base':{'origin':list(base),'faces':rectangles(*base)},
            'outer':{'origin':list(outer),'faces':rectangles(*outer)},
        }
    return layout


if __name__ == '__main__':
    import argparse
    parser=argparse.ArgumentParser(description='Inspect Minecraft skin UV faces')
    parser.add_argument('--model',choices=['steve','alex'],default='steve')
    parser.add_argument('--size',type=int,default=64)
    args=parser.parse_args()
    uv=load_uv(args.model)
    check_size(args.size)
    for p,ly,f,rc in iter_faces(uv):
        print(f'{p:10s} {ly:5s} {f:6s}: {scaled_rect(rc,args.size)}')
