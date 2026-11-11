#!/usr/bin/env python3
"""Rebuild visual template PNGs from authoritative coordinate JSON."""
from PIL import Image,ImageDraw
from uv_mapper import load_uv,iter_faces
from pathlib import Path

COLORS={'head':'#eab676','body':'#4e9ec6','right_arm':'#c9d76a',
        'left_arm':'#91cc79','right_leg':'#cc90c9','left_leg':'#d8a667'}

def make(model):
    uv=load_uv(model)
    img=Image.new('RGBA',(64,64),(0,0,0,0))
    d=ImageDraw.Draw(img)
    for part,ly,face,(x,y,w,h) in iter_faces(uv):
        c=COLORS[part]
        rgb=tuple(int(c[i:i+2],16) for i in (1,3,5))
        rgba=rgb+(180 if ly=='base' else 90,)
        d.rectangle((x,y,x+w-1,y+h-1),fill=rgba)
        d.rectangle((x,y,x+w-1,y+h-1),outline=(*rgb,255))
    out=Path(__file__).resolve().parents[1]/'assets'/f'{model}_template.png'
    img.save(out)
    return out
if __name__=='__main__':
    for model in ('steve','alex'):print(make(model))
