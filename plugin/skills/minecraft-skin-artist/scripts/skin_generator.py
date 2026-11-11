#!/usr/bin/env python3
"""Deterministic UV-safe Minecraft Skin artist.

A ChatGPT agent turns text/reference images into design JSON. This engine renders
all six faces of all six body parts, composes via canonical UV, checks and exports.

Reference photos are *not* used as UV images; no reference photo upload is required.
"""
from __future__ import annotations
import argparse
import json
import re
from pathlib import Path
from PIL import Image, ImageDraw
from uv_mapper import PARTS, LAYERS, FACES, check_size, load_uv, face_rect, paste_face, apply_face_pack

DEFAULT_PALETTE = {
    'skin':'#E9B995', 'skin_shadow':'#C68F71',
    'hair':'#D7DDE5', 'hair_shadow':'#A9B6C8', 'hair_highlight':'#F5F7FE',
    'eyes':'#4A91D1', 'eye_white':'#FBF9F4', 'brows':'#4B4351', 'mouth':'#995D63',
    'top':'#222631', 'top_shadow':'#141821', 'top_highlight':'#414859',
    'trim':'#83B5F0', 'pants':'#2A3047', 'pants_shadow':'#1C2133',
    'shoes':'#14151F', 'shoes_highlight':'#636E83', 'accent':'#E9EEF7',
    'streak':'#50D9DA', 'streak_shadow':'#369EA6', 'eye_left':'#4BD7D5',
    'eye_right':'#AD83E0', 'eye_light':'#D9F3F5', 'lash':'#41304D',
    'blush':'#E5A4AE', 'hairpin':'#F6D587', 'fabric_light':'#D8D5E4',
    'fabric_shadow':'#9690B0', 'strap':'#29253E', 'gold':'#D9B878'
}
DEFAULT_FEATURES = {
    'hair_style':'short', 'outfit':'hoodie', 'sleeves':'long',
    'expression':'neutral', 'eyewear':'none', 'hood':True,
    'pants_style':'trousers', 'shoes_style':'sneakers', 'pattern':'none',
    'theme':'techwear'
}


def color(value: str, fallback='#000000') -> tuple[int,int,int,int]:
    s=str(value or fallback).strip().lstrip('#')
    if len(s)==3: s=''.join(ch*2 for ch in s)
    if len(s)==6: s+='FF'
    if len(s)!=8 or not re.fullmatch('[0-9a-fA-F]{8}',s):
        raise ValueError(f'invalid color: {value!r}')
    return tuple(int(s[i:i+2],16) for i in (0,2,4,6))


def shade(c:tuple[int,...],factor:float) -> tuple[int,int,int,int]:
    return tuple(max(0,min(255,round(n*factor))) for n in c[:3])+(c[3],)


class PixelArtist:
    """Draw at UV texel resolution; local coords can be fractional for HD detail."""
    def __init__(self, dims:tuple[int,int], scale:int):
        self.w,self.h=dims
        self.scale=scale
        self.image=Image.new('RGBA',(self.w*scale,self.h*scale),(0,0,0,0))
        self.d=ImageDraw.Draw(self.image)

    def rect(self,x0,y0,x1,y1,c):
        # x1/y1 exclusive, coordinates in native 64x64 UV units.
        x0=max(0,min(self.w*self.scale,round(x0*self.scale)))
        y0=max(0,min(self.h*self.scale,round(y0*self.scale)))
        x1=max(0,min(self.w*self.scale,round(x1*self.scale)))
        y1=max(0,min(self.h*self.scale,round(y1*self.scale)))
        if x1>x0 and y1>y0:
            self.d.rectangle((x0,y0,x1-1,y1-1),fill=c)

    def border_edges(self,bg,hi,shadow):
        self.rect(0,0,self.w,self.h,bg)
        if self.w>=2:
            self.rect(0,0,1,self.h,hi)
            self.rect(self.w-1,0,self.w,self.h,shadow)


def palette_for(design):
    p=DEFAULT_PALETTE.copy()
    p.update(design.get('palette',{}))
    return {k:color(v) for k,v in p.items()}


def feature_for(design):
    f=DEFAULT_FEATURES.copy()
    f.update(design.get('features',{}))
    for k in ['hair_style','outfit','sleeves','expression','eyewear','pants_style','shoes_style','pattern','theme']:
        f[k]=str(f[k]).lower()
    return f


def draw_head(a:PixelArtist, ly:str, face:str, p:dict, f:dict):
    w,h=a.w,a.h
    hair=f['hair_style']
    if ly=='base':
        bg=p['skin'] if face in ('front','bottom','left','right') else p['hair_shadow']
        a.rect(0,0,w,h,bg)
        if face=='front':
            a.rect(0,0,w,1,p['hair'])
            if hair!='none':
                a.rect(0,1,2,3,p['hair'])
                a.rect(w-2,1,w,2,p['hair_shadow'])
                a.rect(2,1,w-2,2,p['hair_highlight'])
                if hair in ('long','bob','curly'):
                    a.rect(0,2,1,6,p['hair_shadow'])
                    a.rect(w-1,2,w,6,p['hair'])
            # Whites are small square pixels; pupils are visible in 64x64 skin.
            a.rect(2,3,3,4,p['eye_white'])
            a.rect(5,3,6,4,p['eye_white'])
            a.rect(2,3,2.75,4,p['eyes'])
            a.rect(5,3,5.75,4,p['eyes'])
            a.rect(2,2.5,3.1,3,p['brows'])
            a.rect(5,2.5,6.1,3,p['brows'])
            if f['expression'] in ('smile','happy','cute'):
                a.rect(3,6,5,6.5,p['mouth'])
                a.rect(2.5,5.5,3,6,p['mouth']);a.rect(5,5.5,5.5,6,p['mouth'])
            elif f['expression']=='serious':
                a.rect(3,6,5,6.25,p['mouth'])
            else:
                a.rect(3,6,4.5,6.5,p['mouth'])
            if f['eyewear']=='glasses':
                for xx in (1.5,4.5):
                    a.rect(xx,2.7,xx+2,3,p['top_shadow'])
                    a.rect(xx,3,xx+.3,4.2,p['top_shadow'])
                    a.rect(xx+1.7,3,xx+2,4.2,p['top_shadow'])
                a.rect(3.5,3,4.5,3.3,p['top_shadow'])
        elif face=='top':
            a.rect(0,0,w,h,p['hair'])
            a.rect(1,1,w-1,2,p['hair_highlight'])
            a.rect(w-2,2,w,h,p['hair_shadow'])
        elif face=='back':
            a.rect(0,0,w,h,p['hair'])
            a.rect(w-2,0,w,h,p['hair_shadow'])
            if hair=='short': a.rect(1,7,w-1,8,p['skin_shadow'])
            elif hair in ('long','bob','curly'): a.rect(1,6,w-2,8,p['hair_shadow'])
        elif face in ('left','right'):
            a.rect(0,0,w,3,p['hair'])
            if hair in ('long','bob','curly'):
                a.rect(0,2,w,7,p['hair'])
                a.rect(w-1,3,w,8,p['hair_shadow'])
            a.rect(3,4,5,6,p['skin_shadow'])
        else:
            a.rect(0,0,w,h,p['skin_shadow'])
    else:
        # Character silhouette stays cuboid; overlay creates hair/hood relief.
        if face=='front' and hair!='none':
            a.rect(0,0,w,1,p['hair_highlight'])
            a.rect(0,1,1,3,p['hair'])
            a.rect(6,1,8,2,p['hair_shadow'])
            if hair in ('long','bob'):
                a.rect(0,3,1,5,p['hair_shadow'])
                a.rect(7,2,8,6,p['hair'])
        elif face in ('left','right','back') and hair!='none':
            a.rect(0,0,w,1,p['hair_highlight'])
            if face=='back' and hair in ('long','bob'):
                a.rect(0,4,w,8,p['hair'])
                a.rect(w-1,4,w,8,p['hair_shadow'])
        elif face=='top' and hair!='none':
            a.rect(1,1,w-1,2,p['hair_highlight'])
        if f['hood'] and f['outfit']=='hoodie' and face in ('left','right','back'):
            a.rect(0,h-2,w,h,p['top_shadow'])


def draw_body(a:PixelArtist,ly:str,face:str,p:dict,f:dict):
    w,h=a.w,a.h
    outfit=f['outfit']; front=face=='front';back=face=='back'
    if ly=='base':
        base=p['top_shadow'] if face in ('right','back','bottom') else p['top']
        a.rect(0,0,w,h,base)
        if face=='front':
            a.rect(1,1,w-1,h-1,p['top'])
            a.rect(0,h-1,w,h,p['top_shadow'])
            if outfit=='suit':
                a.rect(2,0,6,6,p['accent'])
                a.rect(3,1,5,6,p['top_shadow'])
                a.rect(3.5,1,4.5,5,p['trim'])
                a.rect(3,6,4,7,p['shoes_highlight'])
                a.rect(3,8,4,9,p['shoes_highlight'])
            elif outfit in ('jacket','coat'):
                a.rect(w/2-.25,1,w/2+.25,h-1,p['trim'])
                a.rect(1,2,2,4,p['top_highlight'])
            elif outfit=='hoodie':
                a.rect(2,1,3,4,p['trim'])
                a.rect(5,1,6,4,p['trim'])
                a.rect(2,7,6,10,p['top_shadow'])
                a.rect(2,7,6,7.5,p['top_highlight'])
                a.rect(3.5,10,4.5,11,p['trim'])
            elif outfit=='armor':
                a.rect(1,2,w-1,9,p['top_highlight'])
                a.rect(2,3,w-2,8,p['top'])
                a.rect(2,h-2,w-2,h-1,p['trim'])
            else:
                a.rect(3,0,5,1,p['accent'])
            if f['pattern']=='stripes':
                a.rect(1,5,w-1,6,p['trim'])
                a.rect(1,9,w-1,9.5,p['trim'])
            elif f['pattern']=='cross':
                a.rect(3,4,5,9,p['trim']);a.rect(2,6,6,7,p['trim'])
        elif back:
            a.rect(1,1,w-1,2,p['top_highlight'])
            if f['hood'] and outfit=='hoodie':
                a.rect(1,0,w-1,4,p['top_shadow'])
                a.rect(2,1,w-2,3,p['top_highlight'])
                a.rect(3,2,5,4,p['top'])
        elif face=='top':
            a.rect(1,1,w-1,h,p['top_highlight'])
        elif face in ('left','right'):
            a.rect(0,0,1,h,p['top_highlight'])
            a.rect(w-1,0,w,h,p['top_shadow'])
    else:
        if front and outfit in ('jacket','coat','suit'):
            a.rect(0,0,2,h,p['top_highlight'])
            a.rect(w-2,0,w,h,p['top_shadow'])
            if outfit=='suit':
                a.rect(2,1,3,4,p['accent']);a.rect(5,1,6,4,p['accent'])
        elif front and outfit=='hoodie':
            a.rect(1,9,w-1,10,p['top_highlight'])
            a.rect(0,h-1,w,h,p['top_shadow'])
        elif back and outfit=='hoodie':
            a.rect(1,0,w-1,3,p['top_highlight'])
            a.rect(2,1,w-2,3,p['top_shadow'])
        elif face in ('left','right') and outfit in ('coat','jacket','armor'):
            a.rect(0,h-2,w,h,p['top_highlight'])


def draw_arm(a:PixelArtist,ly:str,face:str,p:dict,f:dict):
    w,h=a.w,a.h
    long_sleeves=f['sleeves']!='short'
    if ly=='base':
        a.rect(0,0,w,h,p['top'] if face in ('front','left','top') else p['top_shadow'])
        if face=='top':
            a.rect(0,0,w,h,p['top_highlight'])
        elif face=='bottom':
            a.rect(0,0,w,h,p['skin_shadow'])
        else:
            if not long_sleeves:
                a.rect(0,5,w,h,p['skin'])
                a.rect(0,5,w,6,p['top_highlight'])
            else:
                a.rect(0,9,w,10,p['top_highlight'])
                a.rect(0,10,w,h,p['skin'])
                a.rect(0,10,w,10.5,p['top_shadow'])
            if face=='front':
                if f['pattern']=='stripes':
                    a.rect(0,3,w,4,p['trim'])
                a.rect(0,1,1,3,p['top_highlight'])
    else:
        if face=='front' and long_sleeves:
            a.rect(0,1,w,2,p['top_highlight'])
            a.rect(0,8,w,9,p['trim'])
        elif face in ('left','right','back') and long_sleeves:
            a.rect(0,8,w,9,p['top_shadow'])


def draw_leg(a:PixelArtist,ly:str,face:str,p:dict,f:dict):
    w,h=a.w,a.h
    shoes=3 if f['shoes_style']=='boots' else 2
    if ly=='base':
        a.rect(0,0,w,h,p['pants'] if face in ('front','left','top') else p['pants_shadow'])
        if face=='top': a.rect(0,0,w,h,p['pants'])
        elif face=='bottom': a.rect(0,0,w,h,p['shoes'])
        else:
            a.rect(0,h-shoes,w,h,p['shoes'])
            a.rect(0,h-shoes,w,h-shoes+.4,p['shoes_highlight'])
            if face=='front':
                a.rect(0,0,w,1,p['pants_shadow'])
                a.rect(0,2,1,5,p['pants_shadow'])
                a.rect(w-1,1,w,8,p['pants_shadow'])
                if f['pattern']=='stripes':
                    a.rect(0,3,1,h-shoes,p['trim'])
    else:
        if face=='front':
            a.rect(0,0,w,1,p['top_shadow'])
            if f['shoes_style']=='boots':
                a.rect(0,h-4,w,h-3,p['shoes_highlight'])
        elif face in ('left','right','back') and f['pants_style']=='cargo':
            a.rect(0,4,w,6,p['pants_shadow'])
            a.rect(0,4,w,4.5,p['pants'])


def build_skin(design:dict,size:int|None=None,model:str|None=None,
               face_pack:Path|None=None) -> tuple[Image.Image,dict]:
    model=(model or design.get('model','steve')).lower()
    size=check_size(size or design.get('size',64))
    uv=load_uv(model)
    p=palette_for(design)
    f=feature_for(design)
    layer_mode=design.get('layer_mode','double').lower()
    if layer_mode not in ('single','double'):
        raise ValueError('layer_mode must be single or double')
    atlas=Image.new('RGBA',(size,size),(0,0,0,0))
    scale=size//64
    anime_mode=design.get('style','pixel_clean').lower() in ('modern_jp_anime_chibi','anime_chibi')
    if anime_mode:
        from anime_artist import draw as draw_anime
        from premium_artist import refine as refine_anime
    artist={'head':draw_head,'body':draw_body, 'right_arm':draw_arm,
            'left_arm':draw_arm,'right_leg':draw_leg,'left_leg':draw_leg}
    for part in PARTS:
        for ly in LAYERS:
            if ly=='outer' and layer_mode=='single': continue
            for face in FACES:
                rect=face_rect(uv,part,ly,face,64)
                a=PixelArtist((rect[2],rect[3]),scale)
                if anime_mode:
                    draw_anime(a,part,ly,face,p,f)
                    refine_anime(a,part,ly,face,p,f)
                else:
                    artist[part](a,ly,face,p,f)
                paste_face(atlas,a.image,uv,part,ly,face)
    if face_pack is not None:
        if not face_pack.is_dir(): raise ValueError(f'face pack is not a directory: {face_pack}')
        apply_face_pack(atlas,uv,face_pack)
    if layer_mode=='single':
        # Keep second layer empty even when overrides are passed.
        from uv_mapper import region_mask
        mask=region_mask(uv,size,'outer')
        atlas.paste((0,0,0,0),(0,0,size,size),mask)
    if anime_mode:
        from style_validator import validate_style
        style_report=validate_style(atlas,design,model,overridden_faces=face_pack is not None)
        if not style_report['ok']:
            raise ValueError('anime visual constraints failed: '+'; '.join(style_report['errors']))
    return atlas, uv


def parse_basic_prompt(prompt:str) -> dict:
    """Limited offline keyword fallback; the ChatGPT Skill performs real semantic parsing."""
    s=prompt.lower()
    d={'name':'prompt_skin','model':'alex' if any(k in s for k in ('alex','slim','细手臂','纤细手臂')) else 'steve',
       'layer_mode':'double','size':64,'palette':{},'features':{}}
    for n in (64,128,256,512,1024):
        if re.search(rf'(?<!\d){n}\s*(?:x|×|＊|\*)\s*{n}(?!\d)',s) or re.search(rf'(?<!\d){n}\s*(?:像素|分辨率)(?!\d)',s):
            d['size']=n
    p=d['palette']; f=d['features']
    if any(k in s for k in ('银白','白发','白色头发','silver hair','white hair')):
        p.update(hair='#DAE5F4',hair_shadow='#A3B2CA',hair_highlight='#FFFFFF')
    if any(k in s for k in ('黑发','黑色头发','black hair')):
        p.update(hair='#20242E',hair_shadow='#0B0D13',hair_highlight='#454F60')
    if any(k in s for k in ('棕发','brown hair')):
        p.update(hair='#805439',hair_shadow='#503321',hair_highlight='#B0825A')
    if any(k in s for k in ('蓝眼','blue eyes')): p['eyes']='#398EDB'
    if any(k in s for k in ('绿眼','green eyes')): p['eyes']='#51B48B'
    if any(k in s for k in ('红眼','red eyes')): p['eyes']='#CF5863'
    if any(k in s for k in ('连帽','卫衣','hoodie')): f.update(outfit='hoodie',hood=True)
    if any(k in s for k in ('西装','suit','领带')): f.update(outfit='suit',hood=False)
    if any(k in s for k in ('夹克','jacket')): f.update(outfit='jacket',hood=False)
    if any(k in s for k in ('盔甲','armor','armor')): f.update(outfit='armor',hood=False)
    if any(k in s for k in ('长发','long hair')): f['hair_style']='long'
    if any(k in s for k in ('短发','short hair')): f['hair_style']='short'
    if any(k in s for k in ('微笑','笑','smile')): f['expression']='smile'
    if any(k in s for k in ('眼镜','glasses')): f['eyewear']='glasses'
    if any(k in s for k in ('条纹','stripes')): f['pattern']='stripes'
    if any(k in s for k in ('黑色卫衣','黑色连帽','black hoodie','黑色西装')):
        p.update(top='#1C202B',top_shadow='#0B1019',top_highlight='#3B4253')
    return d


def main():
    ap=argparse.ArgumentParser(description='Generate a Minecraft UV-correct PNG skin')
    group=ap.add_mutually_exclusive_group()
    group.add_argument('--design',type=Path,help='semantic design JSON; recommended for ChatGPT skill')
    group.add_argument('--prompt',help='offline basic keyword fallback; full natural language should use agent design JSON')
    ap.add_argument('--out',type=Path,required=True,help='output atlas PNG path')
    ap.add_argument('--size',type=int,help='override design size: 64, 128, 256, 512, 1024')
    ap.add_argument('--model',choices=['steve','alex'],help='override design arm model')
    ap.add_argument('--faces-dir',type=Path,help='optional authored per-face PNG artwork overrides')
    ap.add_argument('--preview',type=Path,help='optional front/back diagnostic preview PNG')
    args=ap.parse_args()
    if args.design:
        design=json.loads(args.design.read_text(encoding='utf-8'))
    else:
        design=parse_basic_prompt(args.prompt or '')
    atlas,uv=build_skin(design,args.size,args.model,args.faces_dir)
    args.out.parent.mkdir(parents=True,exist_ok=True)
    atlas.save(args.out)
    from skin_validator import validate_skin
    report=validate_skin(args.out,uv['model'])
    if report['errors']:
        args.out.unlink(missing_ok=True)
        raise SystemExit('INVALID SKIN: '+'; '.join(report['errors']))
    if args.preview:
        from skin_preview import render_preview
        args.preview.parent.mkdir(parents=True,exist_ok=True)
        render_preview(atlas,uv).save(args.preview)
    print(json.dumps({'ok':True,'path':str(args.out),'model':uv['model'],
                      'size':atlas.width,'checks':report,'preview':str(args.preview) if args.preview else None},ensure_ascii=False,indent=2))

if __name__=='__main__': main()
