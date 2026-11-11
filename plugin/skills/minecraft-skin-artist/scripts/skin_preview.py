#!/usr/bin/env python3
"""Generate front/back 2D diagnostic and enlarged UV atlas preview (not true 3D)."""
from __future__ import annotations
import argparse
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from uv_mapper import load_uv,face_rect


def checker(size,cell=12):
    img=Image.new('RGBA',size,'#e9edf2');d=ImageDraw.Draw(img)
    for y in range(0,size[1],cell):
        for x in range(0,size[0],cell):
            if ((x//cell)+(y//cell))%2:
                d.rectangle((x,y,x+cell-1,y+cell-1),fill='#d8dfe8')
    return img


def cut(atlas,uv,part,layer,face):
    x,y,w,h=face_rect(uv,part,layer,face,atlas.width)
    return atlas.crop((x,y,x+w,y+h))


def make_flat_avatar(atlas,uv,side):
    scale=atlas.width//64
    arm=uv['parts']['right_arm']['dimensions'][0]
    total=8+2*arm
    avatar=Image.new('RGBA',(total*scale,32*scale),(0,0,0,0))
    placement=[
        ('head',arm,0), ('body',arm,8),
        ('right_arm' if side=='front' else 'left_arm',0,8),
        ('left_arm' if side=='front' else 'right_arm',arm+8,8),
        ('right_leg' if side=='front' else 'left_leg',arm,20),
        ('left_leg' if side=='front' else 'right_leg',arm+4,20),
    ]
    for part,x,y in placement:
        base=cut(atlas,uv,part,'base',side)
        outer=cut(atlas,uv,part,'outer',side)
        tile=Image.alpha_composite(base,outer)
        avatar.alpha_composite(tile,(x*scale,y*scale))
    return avatar


def render_preview(atlas:Image.Image,uv:dict) -> Image.Image:
    # Entire atlas, front and back as native-pixel nearest neighbour previews.
    pixel=10
    whole=atlas.resize((640,640),Image.Resampling.NEAREST)
    preview=checker((1080,760),20)
    d=ImageDraw.Draw(preview)
    d.text((30,18),'MINECRAFT SKIN | UV atlas',fill='#26344a')
    d.text((708,18),f"MODEL: {uv['model'].upper()} | {atlas.width}x{atlas.height}",fill='#26344a')
    atlas_bg=checker((640,640),10)
    atlas_bg.alpha_composite(whole)
    preview.alpha_composite(atlas_bg,(30,52))
    for i,side in enumerate(('front','back')):
        avatar=make_flat_avatar(atlas,uv,side)
        scale=max(1,min(18,360//avatar.height))
        avatar=avatar.resize((avatar.width*scale,avatar.height*scale),Image.Resampling.NEAREST)
        x=716+i*172;y=120
        preview.alpha_composite(avatar,(x,y))
        d.text((x+15,90),side.upper(),fill='#26344a')
    d.text((30,715),'Transparent regions shown over checkerboard | 2D diagnostic, not 3D',fill='#475569')
    return preview.convert('RGB')


def main():
    p=argparse.ArgumentParser()
    p.add_argument('image',type=Path);p.add_argument('--model',choices=['steve','alex'],default='steve')
    p.add_argument('--out',type=Path,required=True)
    args=p.parse_args()
    with Image.open(args.image) as im: atlas=im.convert('RGBA')
    args.out.parent.mkdir(parents=True,exist_ok=True)
    render_preview(atlas,load_uv(args.model)).save(args.out)
    print(args.out)
if __name__=='__main__': main()
